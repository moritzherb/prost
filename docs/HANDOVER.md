# Handover: Prost Hub

State on 2026-12-22, about 09:10 UTC. For a new Claude session that has none of the earlier conversation. Read this file completely, then the documents it names when their subject comes up. Check facts that can change (branch heads, staging, pull requests) before relying on them.

## 1. The task

The owner wants the new session to:

1. improve the workflow and the system so that the output gets better, and
2. find and fix every problem it can.

This does not lift the rules in section 4. Defects may be fixed on the working branch. Anything that touches a hosted project, the economy, a published page or money still needs the owner's approval each time.

## 2. Start here

**A new session starts on `main`, which is more than 150 commits behind the work.** The newest work is on `claude/gallant-volta-mdhzp5`, which continues `claude/dice-rewards`. Choose it when creating the session, or run:

```bash
git fetch origin claude/gallant-volta-mdhzp5 && git checkout claude/gallant-volta-mdhzp5 && npm ci && (cd mobile && npm ci)
```

If the new session has been given another branch name to push to, start that branch from `claude/gallant-volta-mdhzp5`, never from `main`.

Then check that the base is healthy: `npx tsc --noEmit -p .`, `npx vitest run`, `npm run test:mobile`. Expected: everything passes (1,831 and 29 tests on 2026-12-22).

| Branch or pull request | What it is |
| --- | --- |
| `claude/gallant-volta-mdhzp5` | **All current work.** Contains every branch below |
| `claude/dice-rewards` | The state before the review of 2026-12-22 |
| [Pull request 267](https://github.com/moritzherb/prost/pull/267) | Draft, only so that CI runs. **Do not merge** |
| Pull requests 263 to 266 | Earlier parts of the same work, stacked on each other, still open. Not to be closed or changed without the owner |
| `main` | What the public website shows. **Every push to `main` publishes the website** (`.github/workflows/deploy.yml`) |

## 3. The product and where it stands

A React 19, TypeScript and Vite web app with 48 drinking games in English and German. The store app (`mobile/`, Expo SDK 58) shows the same web app in a WebView and adds purchases, ads, widgets and sign-in. The backend is Supabase; RevenueCat and AdMob are planned.

| Area | State |
| --- | --- |
| Code | All 48 games and most features are built. Table: `docs/FEATURE_READINESS.md` |
| Audit of December 2026 | 173 findings: 172 defects and one faulty test. **Not all are fixed:** 1 defect was fixed before; 159 defects and the test are corrected in the commits of 2026-12-23, in no build yet; 4 are corrected there and live on staging (two server functions); 5 are corrected on the owner's Mac only, not committed, and active on staging until the owner approves the migration `20270111000000`; 3 are not corrected (one of them, Party's speed, is reduced). Three open issues come on top (section 5, no. 15). **The 60 FPS baseline is not fully met** (Party, PF-1: 60 while playing on, 57 to 60 in the first five seconds; accepted by the owner for build 8 only). **Build 8 is NO-GO** until condition 1 in section T is settled (GitHub's checks green on these commits). Every defect, the changes in behaviour, what was measured, what still needs a phone: `docs/AUDIT.md` |
| Phones | **No test on a physical phone is recorded.** Store builds exist: Android 2 to 5 and iOS 3 to 7. iOS 7 crashes at the start, and by its code Android 2 to 5 do too. The iOS fault is fixed on GitHub (`bab4d68`), the Android one in the commits of 2026-12-23; neither is in a build yet. The Android app started in an emulator on 2026-12-23. Table: `docs/NATIVE_RELEASE_CHECKS.md` |
| Staging, `prost-hub-staging` (`ogbcrkazhvsjiiuxuiay`) | 41 of the 44 migrations: `20270113000000_low_tide.sql`, `20270114000000_who_am_i.sql` and `20270115000000_story_media.sql` are missing. `20270111000000` is in neither. Ads, challenges and Season 1 off. 77 goods for Dice in the Store. Holds test guests only. Record: `docs/STAGING_SETUP.md` |
| Premium in staging builds | Open from the first start, for testing; "Test: Premium for me" in Settings turns it off, to try the locks and the Store (`src/premium/tester.ts`, temporary). The app on the production server never has it. Staging's server still refuses what it checks itself: sharing with a code, the friends' leaderboard, the season's Premium track |
| Production, `prost` (`tjvbycnhkilhvvgmnfki`) | Only the first migration's two tables (`boards`, `backups`), an empty migration history, no Edge Functions. Holds real rows |
| RevenueCat, AdMob staging unit, e-mail sender, Apple and Google sign-in | Not set up. Every test of them so far used a fake |

### The approved plan

1. Groundwork: done.
2. First phone builds on staging: iPhone through TestFlight (profile `testflight`), Android as an APK (`preview`). The two room migrations are applied and tested on staging. **Next: condition 1 in `docs/AUDIT.md`, section T: GitHub's checks green on the audit's commits; build 8 is NO-GO until then. Then the owner approves the iPhone and Android builds separately.** Prepare the plan, do not start a build.
3. Real services on staging: e-mail, Apple, Google, RevenueCat, AdMob.
4. Missing features and content.
5. A complete test round on both phones.
6. The owner decides what the first launch shows.
7. Production and release (`docs/PRODUCTION_MIGRATION_PLAN.md`).

Hidden never counts as finished, and no feature is dropped.

## 4. Rules from the owner

They apply until the owner changes them. An approval covers only what it names.

**Never without explicit approval for that one action:**

- Anything on production. It is never modified, only read when needed.
- Migrations, rollbacks, SQL that writes, Edge Functions or settings on staging.
- Merging, deploying, publishing, EAS builds, store submissions, spending money.
- Switching on ads, challenges, Season 1 or CAPTCHA. CAPTCHA stays off and has no provider yet; when it is needed and unavailable, new guests stay blocked (`docs/CAPTCHA.md`).
- Creating external projects or accounts. Deleting data or accounts.
- Changing reward amounts, odds, limits, achievements, prices or anything else in the approved economy (`docs/PHASE5_ECONOMY.md`). If the code contradicts an approved decision, stop and report it.

**Always:**

- Before every operation on Supabase, confirm that the project is `ogbcrkazhvsjiiuxuiay`. The connector can reach production too.
- Never print or ask for passwords, service-role keys or secret keys. The owner enters them. The owner's e-mail address stays private.
- Never force-push. Preserve existing work. Do not weaken, skip or delete a test to get a green run.
- Say exactly what was tested and how: unit test, local database, browser with a fake backend, staging, real service, simulator, phone. A fake is no proof of a real service. "Finished" follows the columns in `docs/FEATURE_READINESS.md`.
- Ask the owner about economy, prices, policies, security trade-offs and release behaviour. Go on with independent work meanwhile.
- E-mail set-up waits for a domain. No temporary credentials, and no weaker sign-in to get around it.
- RevenueCat: no fake credentials and no purchases until its project exists. The rehearsal of the reward claims rollback on a hosted project is on hold.
- English and German for every visible text. No em dashes or en dashes in new text. No model names in commits, code or documents.

**How the owner likes answers:** short, the result first, plain words, no jargon. At the end: what was not checked and the risks. One clear question when a decision is needed.

## 5. Known problems

Ordered by what they can cost. Numbers of gaps refer to "Known gaps" in `docs/FEATURE_READINESS.md`.

| # | Problem | Where | What to do |
| --- | --- | --- | --- |
| 1 | Never tried on a phone: widgets, shortcuts, sign-in, ads, purchases | `mobile/` | Largest unknown. Needs the approved build. Until then read the native code critically against the current Expo documentation |
| 2 | **Fixed, on staging since 2026-12-22:** late purchases, refunds, sync and deletion around a merge (gap 6) | `20270110000000_late_calls.sql` | Not in production. Apply before purchases go live |
| 3 | No single list says what the public build shows; friends, usernames and sync have no switch on the server (gap 5) | app and SQL | Design it before step 6. The scope is the owner's decision |
| 4 | Rooms whose players close the app early never settle the winner (gap 4) | `src/progress/roomSession.ts`, `session_settle` | Changes who earns what: ask the owner |
| 5 | A room win needs three accounts that are seven days old, so two players can never win (gap 1) | `settle_win` | Owner decision |
| 6 | One person with two phones counts as a room of two | `real_participants` | Owner decision |
| 7 | A guest who merges a third time in one period after repeated claims is refused with `23505` as a whole. Only a changed app can get there; it pays nothing extra | `account_merge` | Low. A clear error would be better |
| 8 | `npm audit` for `mobile/` reports 17 advisories (13 high, 4 moderate), mostly from Expo's build tools. The root has none | `mobile/package-lock.json` | Checked on 2026-12-22 by their dependency paths: all come from build and developer tools (Expo CLI, Metro, React Native's developer server), none is imported by the app. Update with Expo. The proposal of `npm audit` downgrades Expo by several versions: do not run `npm audit fix --force` |
| 9 | Several packages are behind, among them Vite, Vitest, TypeScript and PGlite | `package.json` | One at a time with the full test run |
| 10 | `src/components/Stories.tsx` shows fixed sample stories and nothing imports it. The real stories are the widget on the home screen (`src/home/Stories.tsx`). `src/components/Friends.tsx` keeps friends only on the phone and is imported by `src/hub/FriendsArea.tsx` | `src/components/` | Checked: `Friends.tsx` is the page of a build without a backend. `Stories.tsx` is unused but marked "kept for later": the owner decides |
| 11 | The store app trusts any player id that the page sends | `mobile/App.tsx`, comment `shortcut:` | Reviewed as low while the page shows no foreign HTML. Check again before purchases |
| 12 | The newer `delete-account` function is not deployed on staging. Since 2026-12-26 it also takes a person's story files off: deploy it together with `20270115000000_story_media.sql` | `supabase/functions/delete-account` | Separate approval |
| 13 | RevenueCat's fields and prices were never compared with its current documentation (the host was blocked) | `docs/PREMIUM_BILLING_SETUP.md` | Before billing |
| 14 | Older open items | `docs/PREMIUM_OPEN_ISSUES.md` | 231 lines, many fixed or outdated. Sort them first |
| 15 | A restored backup is mostly overwritten while account sync is on (OP-1); teams in Kemp's and 4er show only after the deal (OP-2); Apple's privacy details are incomplete (OP-3) | `docs/AUDIT.md`, section Q | None blocks build 8. OP-1 and OP-3 before the store release, OP-3 also before ads |
| 16 | Approved for later: when the host has been missing for one minute, a guest gets a clear "Leave" beside "Reconnecting". It is only an offer: nobody is removed by it, and the phone goes on trying to reach the host | `src/screens/Room.tsx`, `src/screens/OnlinePlay.tsx` | Not built yet, not needed for build 8. The wait of 10 minutes (`GUEST_GIVE_UP_MS`) stays |
| 17 | Titanic, Sevens Out and 20 Words or Less were taken out of the app on 2026-12-23, but the server's list of games (`private.games`) still has them. The achievement Completionist asks for every game in that list, so nobody can reach it any more once those three have been listed for 30 days | `private.games`, `evaluate_achievements` | A new migration that takes the three rows out (or marks them retired). Owner's approval |

Open owner decisions are listed at the end of `docs/FEATURE_READINESS.md`.

## 6. Workflow: what to improve

Weak points of the work so far, most useful first.

1. **`CLAUDE.md`: done on 2026-12-22.** Change a rule there and in section 4 together.
2. **Too many documents.** 43 files and about 8,700 lines in `docs/`, several of them replaced by later ones. The same fact, such as the number of migrations, stands in up to eight files and had to be corrected in all of them. Aim for one place per fact, move finished plans to an archive folder, and keep numbers out of prose.
3. **CI has no linter and no browser test.** Since 2026-12-22 the job `database` runs the races, the rehearsal and the Deno checks. Its steps were tried in a container; GitHub runs it with the next pull request.
4. **Browser tests were thrown away.** They were written for one task and lived outside the repository. The most useful ones are now in `docs/handover/`. Turn them into a real end-to-end suite, first for room games, the reward panel and sign-in.
5. **One pull request of 600 files** cannot be reviewed. Propose to the owner how the stack gets to `main`, given that every merge publishes the website.
6. **Preparation is repeated in every session:** PostgreSQL 17 and the Supabase CLI are fetched by hand. A setup script for the cloud environment would save that.
7. **Test runs must not compete.** Three parallel Vitest runs caused 14 false time-outs on 4 cores. The limits are higher now (`vite.config.ts`), but run the full suite alone; it takes about two minutes, most of it starting databases.
8. **Long sessions lose detail.** One task per session, with the state written into the repository at the end.
9. **Skills give contradictory instructions** on length, tests and process. Agree with the owner on the few that should stay switched on.

### How to search for problems

Go area by area: SQL functions and grants, races, Edge Functions, room protocol, sign-in and merge, offline and restart, purchases and ads, native code, accessibility, German texts, performance, then each game. For each finding: reproduce it, write the test that fails, fix the cause, run everything, commit. Keep a list with severity and evidence. Do not report a suspicion as a defect, and do not claim that everything has been found.

First give the owner the list and the order. Fix clear defects on the working branch without waiting; bring decisions to the owner together, not one by one.

## 7. Commands and tools

| Purpose | Command |
| --- | --- |
| Types, all tests, store app tests | `npx tsc --noEmit -p .`, `npx vitest run`, `npm run test:mobile` |
| Website build, store app bundle | `npm run build`, `cd mobile && npm run check` |
| Races on a real PostgreSQL, 178 checks in about a minute | `PGHOST=127.0.0.1 PGPORT=<port> PGUSER=postgres supabase/concurrency/run.sh`. Only against a throwaway local server |
| Production rehearsal, 32 checks | `PG_BIN=<bin of PostgreSQL 17> supabase/rehearsal/run.sh`. Needs the Supabase CLI, not as root |

The container has PostgreSQL 16. Version 17 came from the npm package `embedded-postgres` (`@embedded-postgres/linux-x64`, version 17.12.0-beta.19), the Supabase CLI 2.122.1 from the npm package `supabase`.

GitHub works only through `gh api` (REST). Supabase is reached through its connector: from the cloud container there is no direct database connection, so `supabase db push` does not work there.

`docs/handover/` holds the tools that were outside the repository. `W` is any folder outside it for their output:

- `two-phones.mjs`, with `back.mjs` and `broker.cjs`: two browsers play a whole room game of Speed and claim the room challenge, against the real migrations on a local database. Checked from this folder on 2026-12-22: 12 of 12 in English and in German.

  ```bash
  export W=/var/tmp/prost-e2e && mkdir -p $W && VITE_SUPABASE_URL=http://fake.supabase.test VITE_SUPABASE_ANON_KEY=anon VITE_RELAY_SERVERS=wss://broker.hivemq.com:8884/mqtt npx vite build --outDir $W/web --emptyOutDir
  ```

  ```bash
  node docs/handover/two-phones.mjs en 5301
  ```

- `staging-rooms.mjs` with `staging-lib.mjs`: two rooms over staging's public API, 22 checks. **Creates guests and games on staging, so it needs approval.** `$W/stg.env` holds two lines, the project URL and the publishable key. The library refuses any other project. The paths were changed after the last run on staging, so only their syntax is checked. `$W/state.json` will hold sign-ins: never commit it.
- `challenges-rolled-back.sql`: 19 checks of the room challenges that end in an error on purpose, so nothing is kept. The first ids are test guests on staging whose room counts only for 2026-12-22 UTC; put new ones in.
- `wrap.py`: wraps a migration for the connector in one transaction that checks the environment, the switches, the migration history and the file's MD5 sum.

## 8. What stays behind

The old container is deleted some time after the session ends. Not in the repository: screenshots, logs, the sign-ins of the staging test guests, and the export of the 54 seats made before migration 38. The migrations left those rows unchanged, so the export is not needed any more. Everything else is committed and pushed.

## 9. First message for the new session

```text
Read docs/HANDOVER.md on the branch claude/gallant-volta-mdhzp5 completely before anything else. Work from that branch, not from main.

Your task: improve our workflow and the system so that the output gets better, and find and fix every problem you can.

1. Check that the base is healthy (types, all tests).
2. Create a short CLAUDE.md with the rules and commands from the handover.
3. Review the whole project critically, area by area. Do not trust earlier reports; check them. Give me one list of findings with severity, evidence and the order you propose.
4. Fix clear defects on the working branch, each with a test that failed before. Commit and push normally.
5. Bring me decisions about rewards, prices, security trade-offs and release together, with your recommendation.

The rules in section 4 of the handover stay in force: no production changes, no hosted operations, merges, deployments, builds or activations without my approval for that one action.
```
