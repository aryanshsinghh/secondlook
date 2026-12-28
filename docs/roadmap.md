# Roadmap

Ideas that are **not built yet**. If one matters to you, open an issue to discuss the design before writing code.

## Matching

- **Embeddings as a third signal.** Semantic similarity between the request and each expertise entry, stored in Postgres with pgvector, alongside the lexical score.
- **Learning weights from outcomes.** The `events` table and feedback already record which introductions were accepted and how the calls went; fit the scoring weights to that instead of hand-tuning.
- **Expert-side preferences.** "More like this" and "fewer like this" on introductions.

## Scheduling

- **Calendar integration.** Read free/busy from Google Calendar or Outlook so experts don't type times, and create the event directly.
- **Rescheduling** an existing call without cancelling it.

## Trust

- **Verified credentials.** Confirm a LinkedIn profile or a work email domain and show a badge.
- **Public thank-you notes** on the expert directory, with the requester's consent.
- **Automated screening** of new requests for spam and for shared secrets (API keys in a pasted link or file).

## Community

- **Organisation-private networks.** Restrict sign-up to an email domain or an invite code, for a company or a cohort.
- **Group office hours.** One expert, several people with the same kind of problem.
- **Languages.** Match on a shared spoken language; translate the interface.
- **A public write-up** after a call ("what was wrong and how it was fixed"), opt-in, to build a searchable library.

## Operations

- **Metrics export** (OpenTelemetry) and structured logs.
- **Webhooks or a Slack/Discord bot** to post new open requests into a community channel.
- **An API** for posting requests from other tools, such as an AI assistant offering "ask a human expert" when it is unsure.
