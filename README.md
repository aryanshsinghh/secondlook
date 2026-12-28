# SecondLook

**AI got you 80% of the way. An expert gets you the rest.**

People now build financial models, apps, contracts and pitch decks with AI, in fields they were never trained in. The output looks right, and they can't tell whether it is. SecondLook is an open-source, peer-to-peer network for that gap: describe what you built and where you're stuck, and it finds the member who does that for a living, tells them why they are the right person, and helps the two of you get on a call.

It is free to use, runs on your own infrastructure, and works with no API keys at all.

## How it works

1. **Join with one form.** Say what you do and, if you want to help others, what people can come to you for. No password: you confirm your email with a link.
2. **Ask for a second look.** "I was trying to do this. Claude gave me this. Here's the repo, the spreadsheet or the PDF. This is where I'm stuck."
3. **Matching finds the right person.** A scoring engine ranks every available expert by field, skills, what they've written about their work, seniority, track record and time zone. Optionally, Claude re-ranks the shortlist and writes the note explaining the fit.
4. **The expert gets one email**: who needs help, the problem in their words, and _why you_. One click to say yes or pass. Up to three experts are asked at a time; if they pass or don't answer, the next best are asked automatically.
5. **You book a call.** The expert offers times or a booking link, the requester picks one, and both get a calendar invite and a video link. Afterwards each side leaves feedback, which improves future matches.

It also works as a mentorship network: requests can ask for ongoing guidance, and only experts who opted in to mentoring are considered for those. A members' board and a weekly digest show experts the open requests that fit them, so they can offer help without waiting to be asked.

## Quick start

You need Node.js 22.12 or newer (24 is what CI and the Docker image use).

```bash
npm install
```

```bash
npm run dev
```

Open http://localhost:3000. That's the whole setup:

- **Database:** an embedded Postgres (PGlite) is created in `.data/`. No server to install.
- **Email:** nothing is sent. Every message, including sign-in links, appears at http://localhost:3000/dev/emails.
- **Matching:** the scoring engine needs no API key.

To explore with a realistic network (ten experts, six requests, introductions at every stage), stop the dev server and run:

```bash
npm run seed
```

Then start it again and sign in as `sam@example.com` (asked for help) or `priya@example.com` (an expert). To see the admin page, put your sign-in address in `ADMIN_EMAILS` in `.env.local`.

## Matching with Claude (optional)

With credentials for the Claude API, the shortlist from the scoring engine is re-ranked by Claude, which also writes the "why you" note in each introduction email. Without them, the engine writes that note itself from the score breakdown.

```bash
ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart
```

Setting `ANTHROPIC_API_KEY` switches this on automatically. If you signed in with `ant auth login` instead, add `MATCH_LLM=on` to `.env.local`. On a server, put the key in your platform's secret store.

Things to know before you turn it on:

- **What is sent:** the request write-up and the shortlisted experts' professional details (fields, skills, descriptions, years). Names, email addresses, links and files are never sent.
- **Model:** `claude-opus-5-6` by default (`ANTHROPIC_MODEL` to change). That model requires 30-day data retention on your Anthropic organization; with zero data retention, use `claude-opus-5-5`.
- **Fallbacks:** requests opt in to Anthropic's server-side fallbacks, so if a safety classifier declines one it is retried on the model Anthropic recommends.
- **Failure is safe:** any error, refusal or unusable answer falls back to the scoring engine. A match is never blocked on the API.

More in [docs/matching.md](docs/matching.md).

## Configuration

Everything is set through environment variables. [`.env.example`](.env.example) documents all of them; these are the ones a real deployment needs:

| Variable                       | What it does                                                                                            |
| ------------------------------ | ------------------------------------------------------------------------------------------------------- |
| `APP_URL`                      | Public address of the site. Used in every email link.                                                   |
| `AUTH_SECRET`                  | Signs one-click email links. Required in production, 32+ characters.                                    |
| `DATABASE_URL`                 | Postgres 14+. Required in production.                                                                   |
| `EMAIL_PROVIDER`, `EMAIL_FROM` | `resend` (with `RESEND_API_KEY`) or `smtp` (with `SMTP_*`).                                             |
| `ADMIN_EMAILS`                 | Comma-separated addresses that can open `/admin`.                                                       |
| `CRON_MODE`, `CRON_SECRET`     | How scheduled jobs run: inside the server (default), or by calling `/api/cron` on serverless platforms. |
| `STORAGE_DRIVER`               | `local` disk or any S3-compatible bucket for uploaded files.                                            |

## Deploying

The fastest way to see the production build with Postgres and a mail catcher:

```bash
AUTH_SECRET=$(openssl rand -base64 48) docker compose up --build
```

The app is at http://localhost:3000 and caught emails are at http://localhost:8025.

[docs/deployment.md](docs/deployment.md) covers a real launch: Docker on a server, Vercel with hosted Postgres, email deliverability, scheduled jobs, file storage, backups and a pre-launch checklist.

Before you invite people, replace the three template pages (`/privacy`, `/terms`, `/code-of-conduct`) with text that fits your organisation. They are sensible defaults, not legal advice.

## What's in the box

- **Join and sign-in** by emailed link; sessions are stored hashed and can be revoked.
- **Request form** with links and file uploads (documents, spreadsheets, decks, images, code).
- **Two-stage matching** with explainable scores, load balancing across experts, weekly capacity limits and time-zone awareness.
- **Introductions by email** with one-click accept or decline that work without signing in, reminders, expiry and automatic next rounds.
- **Scheduling** by offered time slots (with counter-proposals) or the expert's own booking link; calendar invites and a generated video room.
- **Feedback** from both sides, feeding each expert's rating and responsiveness back into matching.
- **Members' board and weekly digest** so experts can volunteer.
- **Privacy by default:** experts see a first name until they agree to help; emails are exchanged only when a call is set up; data export and account deletion are self-serve.
- **Operations:** transactional email outbox with retries, one-click unsubscribe, rate limits, reporting and moderation, an admin overview, a health endpoint and an audit trail of events.

## Development

| Command                 | What it does                                                        |
| ----------------------- | ------------------------------------------------------------------- |
| `npm run dev`           | Start the app with the embedded database.                           |
| `npm test`              | Run the test suite (in-memory database, no network).                |
| `npm run check`         | Lint, typecheck and test: what CI runs.                             |
| `npm run seed`          | Fill a development database with a demo network.                    |
| `npm run match:explain` | Print how the engine scores sample requests. Use when tuning.       |
| `npm run db:generate`   | Create a migration after changing `src/lib/db/schema.ts`.           |
| `npm run db:migrate`    | Apply migrations (the server also does this on start).              |
| `npm run cron`          | Call the scheduler endpoint on a timer, for platforms without cron. |

The code is a Next.js App Router project in TypeScript:

```
src/app/            pages, server actions and API routes
src/components/     UI
src/lib/services/   business logic: members, requests, matching, intros, jobs
src/lib/matching/   scoring engine, taxonomy, explanations, Claude re-ranker
src/lib/email/      templates, outbox, providers
src/lib/db/         schema and connection (Postgres or embedded PGlite)
drizzle/            SQL migrations
tests/              matching tests and end-to-end flow tests
```

Services never import the web framework, so the whole product loop is tested against an in-memory database: joining, matching, declines and expiry, scheduling, feedback, unsubscribes, privacy rules and rate limits. The email, storage and Claude integrations are thin adapters tested with stand-ins; run them once against your real providers in staging before launch.

[docs/architecture.md](docs/architecture.md) explains how the pieces fit together.

## Contributing

Contributions are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md). To report a security problem, see [SECURITY.md](SECURITY.md). Ideas that aren't built yet are in [docs/roadmap.md](docs/roadmap.md).

## License

[MIT](LICENSE)
