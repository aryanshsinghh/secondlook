# Architecture

SecondLook is one Next.js application with a Postgres database. There are no queues, workers or other services to run: background work happens after the response is sent, and a scheduler tick every few minutes picks up everything else.

```
                       ┌──────────────────────────────────────────────┐
 browser ──────────────►  Next.js (App Router)                        │
                       │    pages · server actions · API routes       │
 email link ───────────►        │                                     │
 (one-click, signed)   │        ▼                                     │
                       │    services  (src/lib/services)              │──► email provider
 scheduler tick ───────►      members · requests · matching           │    (Resend / SMTP)
 (in-process or        │      intros · jobs · admin                   │
  /api/cron)           │        │              │                      │──► Claude API (optional)
                       │        ▼              ▼                      │
                       │    Postgres       file storage               │──► S3-compatible bucket
                       │    (or PGlite)    (disk or S3)               │    (optional)
                       └──────────────────────────────────────────────┘
```

## Layers

| Layer    | Where                              | Rule                                                                                                                                  |
| -------- | ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Web      | `src/app`, `src/components`        | Reads the session, validates input, calls a service, renders. No business rules.                                                      |
| Services | `src/lib/services`                 | All behaviour. Functions take plain data and a clock (`now`), and never import the web framework, so they run unchanged in the tests. |
| Domain   | `src/lib/matching`, `src/lib/time` | Pure functions: scoring, taxonomy, explanations, time zones.                                                                          |
| Adapters | `src/lib/db`, `email`, `storage`   | Postgres or PGlite; Resend, SMTP or console; local disk or S3. Chosen by configuration.                                               |

`src/lib/auth/session.ts` is the only module that touches cookies. Everything below it receives a `User`.

## Data model

Thirteen tables, defined in `src/lib/db/schema.ts`:

| Table           | Holds                                                                                                          |
| --------------- | -------------------------------------------------------------------------------------------------------------- |
| `users`         | Members: profile, whether they offer help, weekly capacity, time zone, email preferences, status.              |
| `expertise`     | What an expert can be asked about: field, title, skills, years, description, track record. Up to six each.     |
| `help_requests` | The brief: goal, what the AI produced, the problem, links, fields, skills, kind, urgency, visibility, status.  |
| `attachments`   | Uploaded files. Stored unattached, then linked to a request when it is posted.                                 |
| `intros`        | One row per (request, expert) pair: status, round, score and breakdown, the "why you" reasons, proposed times. |
| `calls`         | A booked call: start, length, meeting link.                                                                    |
| `feedback`      | A rating and comment from one participant of an introduction.                                                  |
| `login_tokens`  | Single-use sign-in and verification tokens, stored hashed.                                                     |
| `auth_sessions` | Sessions, stored hashed, with a sliding 30-day expiry.                                                         |
| `emails`        | The outbox: every message, its status, attempts and dedupe key.                                                |
| `rate_limits`   | Fixed-window counters.                                                                                         |
| `reports`       | Member reports about a request, for moderators.                                                                |
| `events`        | Append-only audit trail (joins, matching rounds, accepts, declines, moderation).                               |

### A request's life

```
open ──► matched ──► scheduled ──► completed
  │         │            │
  │         └────────────┴──► back to open if the expert or requester cancels
  ├──► closed    (the requester withdrew it)
  └──► flagged   (a moderator hid it)
```

### An introduction's life

```
pending ──► accepted ──► scheduled ──► completed
   │            │            │
   ├─► declined │            └─► cancelled
   ├─► expired  └─► cancelled
   └─► withdrawn   (someone else said yes first)
```

`pending`, `accepted` and `scheduled` are "in flight". A request never has a new round started while any introduction is in flight.

## The main flow

1. **Post.** `createRequest` validates the brief, infers fields if none were chosen, attaches uploads and stores the request. The server action returns immediately and runs matching after the response (`after()`).
2. **Match.** `runMatching` claims the request, scores the pool, optionally re-ranks with Claude, creates up to three `intros` and queues an email to each expert, all in one transaction. See [matching.md](matching.md).
3. **Respond.** The expert's email carries a signed link. Accepting offers times or a booking link; the other pending introductions are withdrawn in the same transaction, so two experts can never both win.
4. **Schedule.** The requester picks a time (or proposes others). `confirmSlot` creates the call, generates a meeting link and emails both people a calendar invite.
5. **After.** The scheduler marks finished calls complete and asks both sides for feedback, which feeds the expert's rating and responsiveness in future matching.

## Email

Email is the product's main surface, so it is treated as data:

- **Outbox.** Services never send mail. They insert a row into `emails` inside the same transaction as the change that caused it, so a message is never sent for something that rolled back, and never lost if the provider is down.
- **Dedupe keys.** Every message has a key such as `intro:<id>` or `call-reminder-day:<id>`. Inserting the same key twice is a no-op, which makes every job safe to repeat.
- **Delivery.** `flushOutbox` runs right after the response that queued the mail; the scheduler tick retries failures with backoff. Rows are claimed before sending, so two servers never send the same message.
- **Preferences.** Each message has a category (`auth`, `intros`, `digest`, `reminders`, `transactional`). Members can turn off the optional ones, or everything except sign-in links. Messages carry `List-Unsubscribe` and `List-Unsubscribe-Post` headers, and `POST /api/unsubscribe` implements one-click unsubscribe.
- **Templates** (`src/lib/email/templates.ts`) are plain functions that return a subject, HTML and text from a small set of blocks. No template engine, and every email has a real plain-text part.

## Identity and links

- **No passwords.** Signing in means clicking an emailed link. Tokens are random, single-use, short-lived and stored only as SHA-256 hashes. The link lands on a page that exchanges the token by `POST`, so mail scanners that open links don't consume it.
- **Sessions** are random tokens in an `HttpOnly`, `SameSite=Lax` cookie, stored hashed, so they can be revoked from the database.
- **Capability links.** Buttons in emails ("I can help", "Pick a time", "Email preferences") work without signing in. Each carries an HMAC over a scope such as `intro:<introId>:<userId>` and an expiry, signed with `AUTH_SECRET`. A capability grants exactly that one action for that one person. Pages reached this way set `Referrer-Policy: no-referrer`.

## Privacy rules

Enforced in the services (`viewerRole`, `canSeeArtifacts`, `resolveIntroActor`), not in the UI:

| Viewer                       | Sees                                                                                       |
| ---------------------------- | ------------------------------------------------------------------------------------------ |
| The requester                | Everything about their request.                                                            |
| An expert who was introduced | Write-up, links, files, and the requester's **first name**.                                |
| …after they agree to help    | The requester's full name and profile.                                                     |
| …once a call is booked       | Each other's email address. (Also when the expert shares a booking link.)                  |
| Members browsing the board   | The write-up and first name only. Never links or files. Only if the requester allowed it.  |
| The public                   | Nothing about requests. The expert directory lists only members who opted in, never email. |

Uploaded files are served only through `/api/files/[id]`, which applies the same rules and always sends them as downloads (`Content-Disposition: attachment`, `nosniff`, a sandboxing CSP), so member-supplied content is never rendered on the site's origin.

## Scheduled work

`runTick` in `src/lib/services/jobs.ts` runs every few minutes. Each job is idempotent and isolated: one failing does not stop the others.

| Job                     | What it does                                                              |
| ----------------------- | ------------------------------------------------------------------------- |
| `expireStaleIntros`     | Releases unanswered introductions and starts the next round.              |
| `remindPendingIntros`   | One nudge to experts who haven't answered.                                |
| `advanceOpenRequests`   | Safety net: matches requests that were missed, retries idle ones.         |
| `sendCallReminders`     | A day before and an hour before each call.                                |
| `completeFinishedCalls` | Marks calls done and asks for feedback.                                   |
| `followUpLinkIntros`    | Follows up introductions arranged through a booking link.                 |
| `sendDigests`           | The digest of open requests that fit each expert.                         |
| `prune…`                | Deletes orphaned uploads, expired tokens and sessions, old rate counters. |
| `deliverQueuedEmails`   | Sends or retries everything in the outbox.                                |

On a long-running server the tick runs in-process (`src/instrumentation.ts`). On serverless platforms the platform's cron calls `/api/cron` with a bearer secret.

## Abuse and safety

- **Rate limits** (`src/lib/rate-limit.ts`) are counters in Postgres, so they hold across instances: sign-ups per IP, sign-in links per address, requests, uploads, volunteer offers and reports per member.
- **Uploads:** an allow-list of document, spreadsheet, image and code extensions; a size cap; at most five per request.
- **Moderation:** any member can report a request. Admins (`ADMIN_EMAILS`) can hide a request, suspend a member, re-run matching and retry failed email from `/admin`.
- **Headers:** a restrictive CSP for framing and form targets, `nosniff`, HSTS in production.

## Rendering model

The app uses Next.js Cache Components. Every page is a static shell plus a `<Suspense>` boundary around the part that needs the request, so navigation paints instantly and personal data is always rendered per request. Nothing personal is cached: the app uses no `"use cache"` at all, and each member-specific component starts with `await connection()`.
