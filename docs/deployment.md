# Deploying SecondLook

SecondLook is a single Node.js server plus Postgres. Anything that can run a container or a Next.js app can host it. This guide covers the two most common setups, then the things that matter on any of them.

## What you need

| Piece    | Requirement                                                                       |
| -------- | --------------------------------------------------------------------------------- |
| Runtime  | Node.js 22.12+ (the Docker image uses 24).                                        |
| Database | Postgres 14 or newer. Any host: Neon, Supabase, RDS, Cloud SQL, or your own.      |
| Email    | A [Resend](https://resend.com) API key, or SMTP credentials from any provider.    |
| A domain | With the DNS records your email provider asks for (SPF, DKIM, DMARC).             |
| Optional | An S3-compatible bucket for uploads; Claude API credentials for smarter matching. |

## Required settings

```bash
APP_URL=https://secondlook.example.org        # exactly what people type; no trailing slash
AUTH_SECRET=...                               # openssl rand -base64 48
DATABASE_URL=postgres://user:pass@host:5432/secondlook
DATABASE_SSL=true                             # for hosted Postgres that requires TLS
EMAIL_PROVIDER=resend                         # or smtp
RESEND_API_KEY=...                            # or SMTP_HOST / SMTP_PORT / SMTP_USER / SMTP_PASS
EMAIL_FROM="SecondLook <hello@secondlook.example.org>"
ADMIN_EMAILS=you@example.org
```

The server refuses to start in production without an `AUTH_SECRET` of at least 32 characters. It warns at start-up if email is not configured or `APP_URL` still points at localhost. [`.env.example`](../.env.example) lists every setting.

> **Keep `AUTH_SECRET` stable.** It signs the one-click links in emails that have already been sent. Rotating it invalidates those links (people can still sign in normally).

## Option A: Docker on a server

```bash
docker build -t secondlook .
```

```bash
docker run -d --name secondlook -p 3000:3000 --env-file .env.production -v secondlook-data:/app/.data secondlook
```

- **Migrations** are applied automatically when the container starts (guarded by a Postgres advisory lock, so several replicas can start together). Set `MIGRATE_ON_START=false` to run `npm run db:migrate` yourself instead.
- **Scheduled jobs** run inside the server every ten minutes. Nothing else to set up.
- **Uploads** are written to `/app/.data/uploads`. Mount a volume there, or use S3 (below). With more than one replica you must use S3.
- **Health check:** `GET /api/health` returns 200 when the database answers.
- Put a reverse proxy (Caddy, nginx, a cloud load balancer) in front for TLS, and make sure it overwrites `X-Forwarded-For` with the real client address rather than passing along whatever the visitor sent: rate limiting uses it to tell visitors apart.

`NEXT_PUBLIC_APP_NAME` and `NEXT_PUBLIC_REPO_URL` are compiled into the browser bundle, so pass them at build time: `docker build --build-arg NEXT_PUBLIC_APP_NAME="Your Network" …`.

`docker-compose.yml` in the repository root runs the app, Postgres and a mail catcher together. It is meant for trying the production build locally, not as a production stack.

## Option B: Vercel (or another serverless host)

1. Create a Postgres database (Neon and Supabase both work) and copy its connection string.
2. Import the repository in Vercel and set the environment variables above.
3. Set the **build command** to `npm run db:migrate && npm run build`, so each deploy applies migrations before it goes live.
4. Add a cron job. Timers don't survive between requests on serverless platforms, so the scheduler has to be called from outside. Set `CRON_SECRET` to a random string and create `vercel.json`:

   ```json
   { "crons": [{ "path": "/api/cron", "schedule": "*/10 * * * *" }] }
   ```

   Vercel sends `Authorization: Bearer $CRON_SECRET` automatically. If your plan only allows daily crons, use any external scheduler (GitHub Actions, cron-job.org, a small VM running `npm run cron`) to `POST /api/cron` with the same header every 10 to 15 minutes. Reminders and round expiry are only as punctual as this call.

5. **Uploads need S3.** Serverless file systems are not persistent, so set `STORAGE_DRIVER=s3`. Vercel also limits request bodies to about 4.5 MB: set `MAX_UPLOAD_MB=4` so people get a clear message instead of a failed upload, and encourage links for larger files.

On other serverless hosts the same three rules apply: set `CRON_MODE=external` and call `/api/cron`; run migrations in the build or release step; use S3 for uploads.

## Email deliverability

This product lives or dies by whether its emails arrive.

- Verify your sending domain with your provider and add the **SPF** and **DKIM** records it gives you, plus a **DMARC** record. Mail from an unverified domain goes to spam.
- Use a real `EMAIL_FROM` address on that domain, and set `EMAIL_REPLY_TO` to an inbox someone reads: members are told they can reply to any email.
- Optional emails already carry one-click unsubscribe headers, which Gmail and Yahoo require from bulk senders.
- Send yourself every kind of email before launch: join as an expert with one address, post a request with another, and walk the flow through to feedback.
- Failed sends are retried five times with backoff, then shown as failed on `/admin`, where you can retry them.

## File storage

```bash
STORAGE_DRIVER=s3
S3_BUCKET=secondlook-uploads
S3_REGION=auto                 # or us-east-1, eu-west-1…
S3_ENDPOINT=https://<account>.r2.cloudflarestorage.com   # omit for AWS S3
S3_ACCESS_KEY_ID=...
S3_SECRET_ACCESS_KEY=...
```

Keep the bucket **private**. Files are only ever served through the app, which checks who is asking.

## Scheduled jobs

| Where you run            | Setting                                | What calls the scheduler                |
| ------------------------ | -------------------------------------- | --------------------------------------- |
| Docker, VM, `next start` | nothing (`CRON_MODE=internal`)         | A timer inside the server.              |
| Vercel, serverless       | `CRON_MODE=external` and `CRON_SECRET` | The platform's cron, or `npm run cron`. |

Every job is idempotent, so overlapping calls, several replicas or a missed run are all safe. `/admin` has a "Run scheduled jobs now" button for checking it by hand.

## Matching with Claude

Optional. Set `ANTHROPIC_API_KEY` in your platform's secret store and matching uses it automatically. See [matching.md](matching.md) for what is sent, the data-retention requirement of the default model, and the cost controls (`MATCH_LLM_CANDIDATES`, `MATCH_LLM_EFFORT`, `MATCH_LLM=off`). One request is made per matching round, not per expert.

## Backups and data

- Back up Postgres on a schedule and test a restore. It holds everything except uploaded files.
- If you use S3, turn on bucket versioning or lifecycle rules to taste. Deleting an account deletes that member's files.
- Members can export their data and delete their account themselves, from their profile.
- The `events` table grows forever by design (it is the audit trail). It is small, but you can archive rows older than a year.

## Before you invite people

- [ ] `APP_URL` is the public HTTPS address, and links in a test email open it.
- [ ] `AUTH_SECRET` is random, 32+ characters, and stored somewhere safe.
- [ ] Emails arrive in the inbox, not spam, from your own domain.
- [ ] `/api/health` returns `{"ok":true}`.
- [ ] The scheduler is running: post a request, then check `/admin` after a tick.
- [ ] `/dev/emails` returns 404 (it always does in a production build).
- [ ] You replaced the template text at `/privacy`, `/terms` and `/code-of-conduct` with your own, including a contact address.
- [ ] `ADMIN_EMAILS` contains the people who will handle reports.
- [ ] You joined as an expert and as a requester, and walked one request through to feedback.
- [ ] Postgres backups are on.

## Scaling notes

- The app is stateless apart from local uploads. With S3 storage you can run as many replicas as you like; rate limits, sessions and the email outbox all live in Postgres.
- Matching scores the whole expert pool in memory for each request. That is comfortable into the tens of thousands of experts. Beyond that, pre-filter candidates by field in SQL before scoring (`loadExpertPool` in `src/lib/services/matching.ts` is the place).
- Set `DATABASE_POOL_MAX` to fit your database's connection limit divided by your replica count. On serverless, use your provider's pooled connection string.
