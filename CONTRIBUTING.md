# Contributing

Thanks for wanting to help. This project exists so people can help each other, and that includes the code.

## Getting set up

```bash
npm install
```

```bash
npm run dev
```

There is nothing else to install: the database is embedded, and emails appear at http://localhost:3000/dev/emails. `npm run seed` (with the dev server stopped) gives you a populated network to click through.

## Before you open a pull request

```bash
npm run check
```

That runs the linter, the type checker and the tests, which is what CI runs. Please also:

- **Add a test for behaviour you change.** Product rules live in `src/lib/services` and are tested in `tests/flow.test.ts` against an in-memory database; matching is tested in `tests/matching.test.ts`. Both are fast.
- **Keep services free of the web framework.** Nothing in `src/lib/services` or `src/lib/matching` may import from `next/*`. Pass `now` in rather than calling `new Date()` deep inside, so tests can control time.
- **Queue email, don't send it.** Use `queueEmail` inside the same transaction as the change, with a dedupe key.
- **Change the schema with a migration.** Edit `src/lib/db/schema.ts`, run `npm run db:generate`, and commit the generated SQL in `drizzle/`.
- **Format** with `npm run format`.

[docs/architecture.md](docs/architecture.md) explains how the pieces fit together and is the best place to start reading.

## What makes a good change

- **Matching quality.** If the engine picked the wrong person for a request you can describe, add it as a fixture and a failing test in `tests/matching.test.ts`, then fix the scoring. `npm run match:explain` prints the score breakdown.
- **The taxonomy.** Missing a field, a related-field link or a skill alias? `src/lib/matching/taxonomy.ts` is one file and easy to extend.
- **Email copy.** Every email is a function in `src/lib/email/templates.ts`. Clearer, shorter and kinder is always welcome.
- **Accessibility and mobile fixes.**
- Anything on the [roadmap](docs/roadmap.md), after an issue to agree the approach.

Please keep pull requests focused: one change, with the reason in the description. For anything large, open an issue first so nobody builds something that won't be merged.

## A note on privacy

This software handles people's unfinished work and their contact details. Changes that widen who can see something (a request's links or files, a surname, an email address) need a clear reason and a test. The rules are listed in the privacy section of the architecture guide.

## Conduct

Be the kind of collaborator you would want reviewing your own first pull request. The [code of conduct](CODE_OF_CONDUCT.md) applies to issues, pull requests and discussions.

## Licence

By contributing you agree that your contribution is licensed under the [MIT licence](LICENSE).
