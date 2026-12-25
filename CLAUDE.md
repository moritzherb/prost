# prost

47 drinking games as a web app (React 19, TypeScript, Vite), in English and German. `mobile/` is the store app (Expo, a WebView shell). `supabase/` is the backend. State, plan and known problems: `docs/HANDOVER.md`. What works and what is only built: `docs/FEATURE_READINESS.md`.

`main` is far behind the work, and **every push to `main` publishes the website**. Start from the branch named in `docs/HANDOVER.md`, section 2.

## Never without the owner's approval for that one action

- Anything on production (`prost`, `tjvbycnhkilhvvgmnfki`). It holds real rows and is only read, when needed.
- Migrations, rollbacks, writing SQL, Edge Functions or settings on staging (`prost-hub-staging`, `ogbcrkazhvsjiiuxuiay`).
- Merging, deploying, publishing, EAS builds, store submissions, spending money.
- Switching on ads, challenges, Season 1 or CAPTCHA.
- Creating outside projects or accounts, deleting data or accounts.
- Changing reward amounts, odds, limits, achievements or prices (`docs/PHASE5_ECONOMY.md`). Code that contradicts an approved decision: stop and report it.

## Always

- Before each Supabase operation, check that the project is staging. The connector reaches production too.
- Never print or ask for passwords, service-role keys or secret keys. The owner's e-mail address stays private.
- Never force-push. Never weaken, skip or delete a test to get a green run.
- A defect gets a test that failed before the fix. Say exactly what was tested and how; a fake proves nothing about the real service.
- Bring decisions about economy, prices, policies, security trade-offs and release to the owner together, with a recommendation.
- Every visible text in English and German: `t('English text')`, German in `src/i18n/de/`.
- No em dashes or en dashes in new text. No model names in commits, code or documents.
- Answers to the owner: short, result first, plain words; at the end what was not checked and the risks.

## Commands

| What | Command |
| --- | --- |
| Types | `npx tsc --noEmit -p .` |
| All tests, about 2 minutes, nothing heavy beside it | `npx vitest run` |
| Some tests | `npx vitest run src/net supabase/tests/shop.test.ts` |
| Store app | `npm run test:mobile`, `cd mobile && npm run check` |
| Website build | `npm run build` |
| Races, about 1 minute, throwaway local PostgreSQL 16 only | `PGHOST=127.0.0.1 PGPORT=<port> PGUSER=postgres supabase/concurrency/run.sh` |
| Rehearsal of the production migration, not as root | `PG_BIN=<PostgreSQL 17 bin> SUPABASE=<cli> supabase/rehearsal/run.sh` |
| Types of the Edge Functions | `cd supabase/functions && deno check --no-lock --node-modules-dir=none */index.ts` |

How to get PostgreSQL 17, the Supabase CLI and Deno: the `database` job in `.github/workflows/ci.yml`. A room game in two browsers: `docs/HANDOVER.md`, section 7.

## Database changes

- A migration that exists is never edited. Add a new one with a later timestamp, a rollback of the same name plus `_down` in `supabase/rollbacks/`, a test, and its line in `docs/PRODUCTION_MIGRATION_PLAN.md`.
- Whatever pays, charges, moves or deletes a player's rows takes `private.lock_xp(player)` first, before any row lock. Two players: in id order. Anything that can happen at the same moment gets a scenario in `supabase/concurrency/run.sh`.
- Every function: `set search_path = ''`, rights taken from `public` and `anon`, tables closed to phones.

## Code

- Look for an existing helper before writing one (`src/lib`, `src/components`). Comments say why, not what. A shortcut with a known limit: `// shortcut: <limit>, <when to do better>`.
- `docs/` has one place per fact. Correct the document that holds it instead of adding a new one.
