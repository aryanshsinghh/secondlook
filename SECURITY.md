# Security

## Reporting a vulnerability

Please **don't open a public issue** for a security problem. Use GitHub's private vulnerability reporting on this repository ("Security" tab → "Report a vulnerability"). If that isn't available, contact the maintainers privately through the address on the repository owner's profile.

Tell us what you found, how to reproduce it, and what an attacker could do with it. You should hear back within a few days. Please give us a reasonable chance to release a fix before you publish details.

If you run your own instance and found the problem there, the same applies: report it here so every instance gets the fix.

## What counts

Things we especially want to hear about:

- Seeing a request's links or files, a member's surname or email address, or a call's details without being entitled to (the rules are in `docs/architecture.md`).
- Acting as another member: forging or reusing a sign-in link, a session, or a one-click email link.
- Bypassing rate limits in a way that allows spam or enumeration of members.
- Getting uploaded content to execute in a visitor's browser on the app's origin.
- Injection of any kind, and server-side request forgery.

## How the app is built to be safe

- **No passwords.** Sign-in is by emailed link; tokens are random, single-use, short-lived, stored as SHA-256 hashes, and exchanged by `POST` so link scanners can't consume them.
- **Sessions** are random tokens in an `HttpOnly`, `SameSite=Lax`, `Secure` (on HTTPS) cookie, stored hashed.
- **One-click email links** carry an HMAC over a narrow scope (one introduction, one member) and an expiry. They grant that one action and nothing else.
- **Authorisation lives in the services**, not the UI. Every server action and API route re-checks who is asking.
- **Uploads** are restricted by extension and size, stored under random keys, and only ever served as downloads with `nosniff` and a sandboxing CSP.
- **SQL** goes through a query builder with bound parameters.
- **Outbound requests** are made only to the configured email provider, storage bucket and the Claude API. Links members submit are never fetched by the server.
- **The development outbox** (`/dev/emails`), which shows sign-in links, does not exist in production builds.

## Operator responsibilities

If you host an instance, you are responsible for: keeping `AUTH_SECRET` and provider keys secret, serving the site over HTTPS, keeping the bucket private, configuring your reverse proxy to set the client IP header correctly, backups, and applying updates. One-click links appear in URLs, so treat your access logs as sensitive.
