# Volunteer Scheduling — Work Plan

Nov 29, 2026 · @Rajeev

Twelve phases take the project from an empty repository to a submitted, deployed system. They are ordered by dependency, not by calendar: a phase is finished when its done-when is true. "Blueprint section N" points to the technical design, and test numbers refer to the lists in Blueprint sections 11 and 16.

The [completed work plan](docs/plan.md) records the actual build order, the time budget, and deployment evidence.

## How the plan works

- A phase is finished only when its done-when is true and its tests pass. Do not start the next phase before that.
- Every phase ends with a commit that has a clear message, and five minutes appended to `decisions.md` and `ai-prompts.md`. Docs written from memory at the end are the most common weak point.
- Rules before screens: a missing screen costs less than a missing rule.
- No stretch ideas until all ten goals pass their tests and are documented.
- If a phase overruns, cut in this order: chart polish, the note UI, CSV niceties, dashboard extras. Never cut the rules.

## Phases at a glance

| Phase | Builds | Goals | Blueprint sections | Why it comes here |
| --- | --- | --- | --- | --- |
| 0. Setup | Repo, CI, environment | none | 2 | Every later step needs a repeatable, green base |
| 1. Database | Schema, constraints, triggers, fill-state view | 4 and 9 (foundations) | 4, 5, 16 | Every rule lives here, and the unverified Postgres behaviour must be proven before anything is built on it |
| 2. Auth and access | Accounts, sessions, guards, error catalogue | 1 | 7, 8 | No endpoint exists before it is guarded |
| 3. Programs and membership | Programs, archive, members | 1, 2, 5 | 7, 8, 10 | Shifts and signups depend on both |
| 4. Shifts | Create, edit, delete | 3 | 4, 5, 6 | Signups attach to shifts |
| 5. Lifecycle | Signup, cancel, close, events | 4, 9 | 5, 6 | The riskiest logic, built while the codebase is still small |
| 6. Discovery and history | Shift list, timeline, notes | 6, 9 | 8, 9 | They read the states that phase 5 produces |
| 7. Scheduling | Recurring generator, roster CSV | 7 | 9 | Builds on shift creation |
| 8. Alerts and dashboard | Alerts, badge, dashboard | 8, 10 | 9, 16 | Aggregates over everything above |
| 9. Seed and harden | Demo data, security and performance pass | all | 7, 13, 16 | Needs every feature present |
| 10. Deploy | Live on Vercel and Supabase | all | 12 | Needs a seeded, hardened app |
| 11. Docs and submission | Five docs, `SUBMISSION.md`, final walkthrough | all | 15 | The docs are kept current all along; this is the last pass |

## Phase 0: Setup

1. Create the public GitHub repository, copy in the five `docs/` stubs, `.gitignore` and `SUBMISSION.md`, and make the first commit.
2. Scaffold Next.js (TypeScript, App Router). Add Tailwind, shadcn/ui, Vitest, zod, `postgres`, bcryptjs and `jose`.
3. Create the Supabase project. Put `DATABASE_URL`, `DIRECT_URL`, `SESSION_SECRET` and `ORG_TIMEZONE` in `.env.local`, and commit `.env.example`.
4. Write the three shared modules: `db.ts` (pooled client with `max: 1` and `prepare: false`, plus a `tx()` helper), `clock.ts` and `errors.ts`.
5. Add `GET /api/health` and a GitHub Actions workflow that runs the type check, lint and tests against a Postgres service container.

**Done when:** the app boots locally, `/api/health` answers, and CI is green.

## Phase 1: Database foundation

1. Migration 0001: the extensions (`btree_gist`, `citext`), then `users`, `programs` and `program_members`.
2. Migration 0002: `shifts` with its CHECK constraints and the unique slot index.
3. Migration 0003: `signups` with the partial unique index, the overlap exclusion constraint and the `during` sync trigger.
4. Migration 0004: `shift_events` with the immutability triggers (UPDATE, DELETE, TRUNCATE) and `alert_dismissals`.
5. Migration 0005: the `shift_status` view, the indexes and Row Level Security.
6. Write `scripts/migrate.ts`, which applies the files in order and records which have run.
7. Run the early checks from Blueprint section 16 in SQL and record each outcome in `decisions.md`.

**Done when:** the migrations build an empty database and every early check has a recorded result.

## Phase 2: Auth and access

1. Write the error catalogue: `DomainError(code, status, message)` and its mapping to HTTP responses.
2. Build register (volunteer only) and login with bcrypt, one uniform failure message, and the login rate limit.
3. Issue the signed session cookie (`HttpOnly`, `Secure`, `SameSite=Lax`) holding only the user id. Add `GET /me` and logout.
4. Write the guards `requireUser`, `requireRole` and `visibleProgramIds`, plus the `Origin` check on every non-GET request.
5. Seed the two coordinator accounts by script, never through registration.
6. Tests: wrong password, a volunteer on a coordinator route (403), an out-of-scope program (404), a rejected cross-site request.

**Done when:** the permission matrix in Blueprint section 7 is enforced and tested for every route that exists.

## Phase 3: Programs and membership

1. Programs service: create, edit, archive, restore, and a list that hides archived programs by default.
2. Membership service: add and remove, refusing removal while the volunteer has upcoming active signups.
3. A volunteer's own programs view, built on `visibleProgramIds`.
4. UI: login and register pages, navigation, programs list, program detail, member management.
5. Tests: archiving keeps the program's shifts and data, and a volunteer sees only their own programs.

**Done when:** goals 1, 2 and 5 can be demonstrated in the browser.

## Phase 4: Shifts

1. Shift service: create with date, start, duration, location and headcount; compute `ends_at`; write the `created` event.
2. Edit with the rules: headcount not below the active signups, no edit once Closed, and a time change rejected if it causes an overlap. Write `updated`, and `state_changed` when the derived state moves.
3. Delete as a soft delete, cancelling the shift's active signups with events in the same transaction.
4. UI: the shifts inside the program page, with create, edit and delete forms that show the server's error message.
5. Tests: the CHECK constraints and the edit rules that do not need signups.

**Done when:** goal 3 works through the API and the UI.

## Phase 5: Lifecycle

1. Signup service, following the transaction in Blueprint section 6: lock, validate, authorise, membership, duplicate pre-check, headcount, insert, events.
2. Map database errors `23P01` and `23505` to `OVERLAP` and `ALREADY_SIGNED_UP`.
3. Cancel service: the repeat-safe update, the events, and the alert-dismissal reset when a Filled shift drops below full inside the alert window.
4. Close service: allowed only after `ends_at`, and it locks out signups, cancels and edits.
5. Shift page UI: sign up, cancel and close buttons that show the server's message, and a fill-state badge.
6. Tests 1-7, 9, 11 and 12, including the 5-way concurrency test.

**Done when:** every row of the illegal-move table in Blueprint section 5 has a passing test.

## Phase 6: Discovery and history

1. The shift list as one parameterised SQL statement over `shift_status`: search, filters, whitelisted sort, `LIMIT` and `OFFSET`, and the total. Escape `%` and `_` in the search text.
2. Scope volunteers with `visibleProgramIds` and hide archived programs by default.
3. UI: the list page with filters, sort, pagination and the total.
4. The read-only timeline per shift and the coordinator note form.
5. Tests: each filter, each sort, pagination totals including an out-of-range page, volunteer scope, and a timeline that lists every event type and offers no edit.

**Done when:** goals 6 and 9 work and the browser never receives every shift.

## Phase 7: Scheduling and roster

1. Generator service: validate and cap the date range, build each occurrence from the local date and time, then `INSERT ... ON CONFLICT DO NOTHING RETURNING`, and write the `created` events.
2. Return `{ created, skipped }` with the reasons `holiday` and `already_exists`.
3. UI: a form for weekday, start, duration, location, headcount, range and holiday dates, showing both lists afterwards.
4. Roster CSV: every member with total hours from active signups, with escaping and the formula guard.
5. Tests: test 10, a re-run that creates nothing, the daylight-saving case, and the CSV content.

**Done when:** goal 7 works end to end.

## Phase 8: Alerts and dashboard

1. Alert query using the definition in Blueprint section 16: local date from today to today + 3, not yet ended, Open or Partially Filled, not dismissed.
2. Dismiss endpoint and the badge count in the navigation.
3. Dashboard queries: the four weekly numbers, the breakdown by state and by program, and `generate_series` for the 8 weeks.
4. UI: alerts page, navigation badge, and the dashboard with its charts.
5. Tests 8 and 13, week boundaries in `ORG_TIMEZONE`, and empty weeks showing zero.

**Done when:** goals 8 and 10 work and tests 8 and 13 pass.

## Phase 9: Seed and harden

1. Write the seed script relative to today: 2 coordinators, about 12 volunteers, 3 programs plus 1 archived, shifts in the past and the next 3 days covering Open, Partially Filled, Filled and Closed, and a few dismissed alerts.
2. Walk the flaw list in Blueprint section 16 and the safeguards in section 7, ticking each one.
3. Run `EXPLAIN ANALYZE` on the list and dashboard queries against a larger seed, and switch to a LATERAL count if the view is slow.
4. Read every error message once for clarity.

**Done when:** an empty database plus the seed script gives a demo that shows every goal.

## Phase 10: Deploy

1. Follow the release checklist in Blueprint section 12.
2. Walk every goal on the live site as a coordinator and as a volunteer.

**Done when:** the live URL works for both demo logins and `/api/health` reports the deployed commit.

## Phase 11: Docs and submission

1. Finalise `architecture.md`, `schema.md`, `decisions.md` (at least five entries, one of them a real reversal), `plan.md` (what actually happened against this plan) and `ai-prompts.md`.
2. Complete `SUBMISSION.md`: links, demo credentials, stack, goal checklist, time spent, next steps and what you are least happy with.
3. Do the final walkthrough below on the live site in a private window.
4. Submit the repository URL, the live URL and `SUBMISSION.md`.

**Done when:** all five docs and `SUBMISSION.md` hold real content and the walkthrough passes.

## Commit plan

Small commits show the order you built in. Aim for several per phase.

| Phase | Example commits |
| --- | --- |
| 0 | `init repo with docs stubs and gitignore`, `scaffold next app with tests and ci`, `add health endpoint` |
| 1 | `add users, programs and membership tables`, `add shifts and signups with overlap constraint`, `make shift events append-only`, `add shift status view and rls` |
| 2 | `add register and login with bcrypt`, `add session cookie and role guards`, `add origin check and login rate limit` |
| 3 | `add programs service with archive and restore`, `add membership rules`, `add programs and members ui` |
| 4 | `add shift create and edit with rules`, `add soft delete that cancels signups` |
| 5 | `add signup transaction with row lock`, `add cancel and close`, `map constraint errors to messages`, `add concurrency test` |
| 6 | `add server-side shift list`, `add timeline and notes` |
| 7 | `add recurring generator with created and skipped report`, `add roster csv export` |
| 8 | `add alerts with dismissal and reset`, `add dashboard queries and charts` |
| 9 | `add seed script`, `fix flaws found in review` |
| 10 | `add deploy config`, `record live url and credentials` |
| 11 | `fill docs and submission` |

## What to write in the docs as you go

| After phase | Add to |
| --- | --- |
| 0 | `plan.md`: the phases as intended |
| 1 | `schema.md`: tables, which constraints live in the database and which in code, the denormalised `during` column. `decisions.md`: PostgreSQL, the exclusion constraint, the events table |
| 2 | `decisions.md`: cookie session with the role read from the database, volunteer-only registration |
| 3 | `decisions.md`: archive semantics and the member-removal rule |
| 4 | `decisions.md`: soft delete that cancels signups |
| 5 | `architecture.md`: the request path of a signup. `decisions.md`: the row lock and derived fill state. `ai-prompts.md`: any wrong output and the fix |
| 6 | `decisions.md`: offset pagination |
| 7 | `decisions.md`: the unique shift slot and daylight-saving handling |
| 8 | `decisions.md`: the alert window and global dismissal |
| 9 | `schema.md`: what breaks at 100x the data. `decisions.md`: any decision you reversed |
| 10 | `SUBMISSION.md`: links, credentials, the wake-up note |
| 11 | All five docs final, and `plan.md` rewritten with what actually happened |

## If you must drop goals

Finish fewer goals properly rather than all ten half-done. Protect goals 1 to 5 and 9, plus deployment and the docs. Then add the rest in this order: 6, 10, 7, 8. Say plainly in `SUBMISSION.md` which goals are partial.

## Final walkthrough

Run this on the live site, as both a coordinator and a volunteer, before submitting.

| Goal | Check |
| --- | --- |
| 1 | Sign in as a volunteer and try a coordinator-only action: it is refused. The volunteer sees only their own programs. |
| 2 | Archive a program as a coordinator: it leaves the default lists and its shifts remain. Restore it. |
| 3 | Create, edit and delete a shift, and open the program to see its shifts. |
| 4 | Fill a shift to its headcount and watch the state change. Try a signup on the Filled shift and on an overlapping shift: both give a clear message. Cancel and watch the state re-derive. Close a past shift, then try to sign up or cancel: refused. |
| 5 | Sign up as a volunteer who is not a member: refused. Add them as a coordinator and retry. |
| 6 | Search, filter by program, fill state and date, sort by each field, and page through. The total is shown, and the browser receives only one page. |
| 7 | Generate a weekly schedule with one holiday and one clashing shift: both lists are reported. Download the roster CSV. |
| 8 | The dashboard shows the four numbers, both breakdowns and the 8-week chart, with empty weeks at zero. |
| 9 | Open a shift's timeline: creation, state changes, signups and cancellations with who made them, and notes. There is no edit or delete control. |
| 10 | An understaffed shift appears in alerts with a badge. Dismiss it. Cancel a signup on a Filled shift within three days: the alert returns. |
