# How matching works

Matching decides who gets an email. An expert's attention is the scarce resource in this network, so the engine is built to be **right, explainable and quiet**: it would rather ask nobody than ask the wrong person.

It runs in two stages.

```
request ──► stage 1: scoring engine ──► shortlist ──► stage 2: Claude (optional) ──► batch of up to 3 intros
            (always on, no API key)                    re-ranks and writes "why you"
```

## Stage 1: the scoring engine

`src/lib/matching/score.ts`. Deterministic, runs in-process, needs no API key.

**Who is considered.** Verified, active members who offer help, are not paused, have at least one expertise entry, are under their weekly limit, have not already been asked about this request, and are not the requester. Mentorship requests only go to people who opted in to mentoring.

**What is scored.** Six signals, each between 0 and 1:

| Signal         | Weight | What it measures                                                                                                                                             |
| -------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Domain         | 0.28   | How close the expert's fields are to the request's. Same field scores 1; related fields (declared in the taxonomy) and fields in the same area score less.   |
| Skills         | 0.26   | Overlap between the skills the request needs and the expert's tags. Aliases are folded ("k8s" is "kubernetes"); rare skills count for more than common ones. |
| Text           | 0.24   | TF-IDF similarity between the request write-up and what the expert wrote about their work. The "where I'm stuck" section counts most.                        |
| Seniority      | 0.08   | Years in the matching field, with diminishing returns after about twelve.                                                                                    |
| Reputation     | 0.08   | Average feedback rating, smoothed so one review doesn't swing it.                                                                                            |
| Responsiveness | 0.06   | Share of past introductions the expert answered, also smoothed.                                                                                              |

If the requester picked no field, fields are inferred from the text; if nothing can be inferred, that weight is dropped and the others are renormalised. The same happens when no skills are named. Mentorship requests shift some weight from text and skills to seniority and reputation, and urgent requests shift some from text to responsiveness.

**Adjustments.** The weighted score is then multiplied by three gentle factors: load (an expert near their weekly limit ranks a little lower, which spreads requests around), time-zone overlap of normal working hours, and a small boost for people who have never been asked, so newcomers get a first chance.

**The relevance gate.** Soft signals alone never earn an email. A candidate must have a matching field, or real skill overlap, or strong text similarity; a merely _related_ field needs some lexical evidence too. Candidates below `MATCH_MIN_SCORE` (default 0.3) are dropped. If nobody passes, nobody is asked, the requester is told we are still looking, and the request stays on the members' board.

To see the engine's reasoning on sample data:

```bash
npm run match:explain
```

## Stage 2: Claude (optional)

`src/lib/matching/llm.ts`. Enabled when Claude API credentials are present (`MATCH_LLM=auto`), or forced with `on` / `off`.

The top `MATCH_LLM_CANDIDATES` (default 8) from stage 1 are sent to Claude in a single request, with the request write-up. Claude returns, for each candidate, a fit score, a verdict (`strong`, `good`, `partial`, `not_a_fit`) and the note that goes in the introduction email: a one-line headline, two to four specific reasons, and what the requester needs from this person. It writes each reason twice, once to the expert and once to the requester, who sees why this person was chosen as soon as they agree to help.

- Candidates marked `not_a_fit` are dropped. The rest are re-ordered by a blend of Claude's score and the engine's.
- Claude never widens the pool: it can only re-order or remove people stage 1 already found relevant.
- Candidates are identified by opaque keys (`c1`, `c2`…). **Names and email addresses are never sent**, nor are links or files.
- The response is schema-validated. A refusal, a truncated answer, a schema failure, a timeout or any API error means stage 1's ranking and reasons are used unchanged.
- Requests opt in to Anthropic's server-side fallbacks (`fallbacks: "default"`), so a request declined by a safety classifier is retried on the model Anthropic recommends.

The default model is `claude-opus-5-6`, which requires 30-day data retention on the Anthropic organization. Organizations with zero data retention should set `ANTHROPIC_MODEL=claude-opus-5-5`.

Without stage 2, the "why you" note is written by `src/lib/matching/explain.ts` from the score breakdown. It only ever states things that are true of the expert's own profile: the expertise entry that matched, the skills that overlap, their real years in that field. Like Claude, it writes every reason for both readers.

## Rounds

`src/lib/services/matching.ts`.

- Each round asks the best `MATCH_BATCH_SIZE` experts (default 3) at once.
- **The first to say yes gets the introduction.** The other invitations are withdrawn; anyone who opens theirs afterwards sees that it has been taken care of.
- An expert who declines frees their slot straight away. If everyone in a round declines, or the round expires after `INTRO_TTL_HOURS` (default 120), the next best candidates are asked.
- After `MATCH_MAX_ROUNDS` (default 3) the requester is told we are still looking. The request stays open on the members' board.
- Experts get one reminder, `INTRO_REMINDER_HOURS` (default 48) after the first email.

Matching runs:

1. right after a request is posted;
2. when an expert declines, or a round expires;
3. **when a new expert joins or an expert updates their profile**, for waiting requests that person fits;
4. twice a day for any open request with nobody in flight, as a safety net.

A request is claimed with a timestamp before each run, so two triggers firing together can't both send a batch, and a unique index on (request, expert) guarantees nobody is asked twice.

## The other direction

Experts don't have to wait to be asked. The members' board lists open requests ranked by fit for the person viewing it, and a digest (at most once every `DIGEST_INTERVAL_DAYS`) emails each expert up to three open requests they fit and haven't been asked about, once a request has been open for six hours. Both use stage 1 only. An expert who volunteers is introduced directly.

## Tuning

- **Taxonomy** (`taxonomy.ts`): fields, which fields are related, skill aliases and the phrases used to infer a field from free text. Adding a field for your community is a small change in one file.
- **Weights and gates** (`score.ts`): change a number, run `npm run match:explain` and `npm test`. The tests in `tests/matching.test.ts` pin the behaviours that matter (the banker beats everyone for an LBO model; nobody is emailed about an unrelated request; a busier expert ranks below an equally good free one).
- **Feedback loop:** ratings and response history are recomputed from the database on every run, so the engine improves as the network is used. The `events` table records every round (pool size, how many were asked, whether Claude was used) for analysis.
