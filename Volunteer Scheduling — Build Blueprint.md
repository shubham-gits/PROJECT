# Volunteer Scheduling — Build Blueprint

BUSY Infotech take-home (Assignment 18)

Stack: Next.js (TypeScript) + Supabase Postgres + Vercel. PostgreSQL enforces the data constraints and derives fill state. Application services enforce permissions, membership, capacity and lifecycle rules, and write the associated timeline events in the same transaction as each shift change.

Companion documents: **Project Info** says what is being built and what counts as finished, and **Work Plan** gives the ordered steps to build it. This document is the technical design.

For the released implementation, see [architecture](docs/architecture.md), [schema](docs/schema.md), and the [verification report](assessment/readme-compliance.md).

## 1. Goal map

Each of the ten goals has one place where its rule is enforced and one test that proves it.

| # | Goal | Enforced in | Proved by |
| --- | --- | --- | --- |
| 1 | Accounts and roles | Session guard on every route; role read from the database on each request | Test 9 |
| 2 | Programs | `archived_at` flag hides a program; its shifts and history stay | Archive and restore test |
| 3 | Shifts in programs | `shifts` table with CHECK constraints; coordinator-only routes | Shift CRUD tests |
| 4 | Shift lifecycle | Fill-state view, signup constraints, row-locked service functions | Tests 1-6 |
| 5 | Program membership | `program_members` primary key; membership check inside the signup transaction | Non-member signup test |
| 6 | Finding shifts | One parameterised SQL query, with `COUNT(*) OVER()` for the total | List filter, sort and page tests |
| 7 | Recurring schedule and CSV | `INSERT ... ON CONFLICT DO NOTHING` inside one transaction | Test 10 |
| 8 | Dashboard | SQL aggregates and `generate_series` for the 8 weeks | Seeded-data test |
| 9 | History you cannot rewrite | `shift_events` table with an immutability trigger | Test 7 |
| 10 | Understaffed alerts | Count query plus `alert_dismissals`, reset when a cancel drops a Filled shift | Test 8 |

## 2. Stack

| Layer | Choice | Why |
| --- | --- | --- |
| App | Next.js (TypeScript), API routes + React UI | One deployment, no sleeping server |
| Database | Supabase Postgres | Constraints, triggers, row locks, exclusion constraints |
| DB access | `postgres` client + plain numbered `.sql` migrations + zod validation | Most logic is SQL, so you can explain every line |
| Auth | Email and password (bcryptjs), HttpOnly signed cookie holding only `userId` | Role is read from the DB on every request, so it can't go stale |
| Hosting | Vercel + Supabase | Both free |
| Tests | Vitest against a real Postgres | Key guarantees live in the DB, so mocks would prove nothing |

If you know Prisma better, use it for simple CRUD, but write the constraints and triggers as raw SQL migrations.

### Configuration and repo layout

Everything secret lives in environment variables. Commit only `.env.example`.

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Supabase pooled connection (port 6543), used by the running app |
| `DIRECT_URL` | Direct or session-mode connection, used only by migrations and tests |
| `SESSION_SECRET` | 32 or more random bytes that sign the session cookie |
| `ORG_TIMEZONE` | One IANA zone (for example `Asia/Kolkata`) for "this week" and "within 3 days" |

```
db/migrations/        numbered .sql files, applied in order by scripts/migrate.ts
scripts/              migrate.ts, seed.ts
src/app/              pages and thin route handlers (src/app/api/...)
src/server/auth/      session cookie and guards: requireUser, requireRole, visibleProgramIds
src/server/services/  signups, shifts, programs, generator, alerts, dashboard, roster
src/server/errors.ts  DomainError and the error-code catalogue
src/server/clock.ts   the one now() helper, so tests can freeze time
tests/                Vitest suites that run against a real Postgres
docs/                 the five required files
```

## 3. Architecture and request path

One deployment on Vercel plus one Supabase database, so there is no separate server to wake up. The example request is a volunteer signing up for a shift.

&#91;embedded content: request path · 4 layers, browser to database\]

The route handler rejects bad input and wrong roles, the service enforces the business rules inside one transaction, and Postgres refuses anything that still breaks an invariant. Every other action follows the same four steps.

## 4. Data model

```
users            id, email (unique), password_hash, name, role (coordinator|volunteer), created_at
programs         id, name, description, archived_at (null = active), created_by, timestamps
program_members  program_id, user_id, added_by, created_at          PK (program_id, user_id)
shifts           id, program_id, starts_at, ends_at, duration_minutes, location,
                 required_headcount (>0), closed_at, closed_by, deleted_at, created_by, timestamps
signups          id, shift_id, volunteer_id, status (active|cancelled), created_by, cancelled_by,
                 cancelled_at, during (tstzrange copy of the shift window), created_at
shift_events     id, shift_id, type, actor_id, volunteer_id, from_state, to_state, signup_id, note, created_at
alert_dismissals shift_id (PK), dismissed_by, dismissed_at
```

**Only Closed is stored.** Open, Partially Filled and Filled come from a view that counts active signups against `required_headcount`. Nothing can set them by hand, and sorting by fill state works in SQL.e

### The three database guarantees

```sql
-- 1. One active signup per volunteer per shift. Cancelled rows stay, so re-signup works.
CREATE UNIQUE INDEX one_active_signup ON signups (shift_id, volunteer_id) WHERE status = 'active';

-- 2. No overlapping shifts for a volunteer, even across programs.
--    Use half-open ranges '[)' so back-to-back shifts are allowed.
ALTER TABLE signups ADD CONSTRAINT no_overlap
  EXCLUDE USING gist (volunteer_id WITH =, during WITH &&) WHERE (status = 'active');

-- 3. Append-only timeline, enforced even against your own code.
CREATE TRIGGER events_immutable BEFORE UPDATE OR DELETE ON shift_events
  FOR EACH ROW EXECUTE FUNCTION forbid_change();   -- raises an exception
-- (add a TRUNCATE trigger too)
```

Also add `UNIQUE (program_id, starts_at) WHERE deleted_at IS NULL` on shifts. The recurring generator needs it for its "already existed" check.

### Where each rule lives

| Database | Application |
| --- | --- |
| One active signup per volunteer per shift, no overlapping active signups, unique active shift slots, append-only events, positive headcount, derived fill state | Roles and membership, signup capacity, closure and other lifecycle decisions, timeline events written in the same transaction as the change, clear error messages |

The service maps database constraint errors to clear messages. Catch SQLSTATE `23P01` (overlap) and `23505` (duplicate). Capacity depends on taking the shift row lock and checking the active signup count inside the transaction described in section 6.

**Deliberate denormalisation:** `signups.during` copies the shift's time window, because an exclusion constraint can't look at another table. A trigger on `shifts` keeps it in sync when a shift's time is edited.

### Fill-state view, checks and indexes

The view is the single definition of fill state. Every list, filter, alert and dashboard query reads it.

```sql
CREATE VIEW shift_status AS
SELECT s.*,
       COALESCE(c.n, 0) AS signup_count,
       CASE
         WHEN s.closed_at IS NOT NULL                   THEN 'closed'
         WHEN COALESCE(c.n, 0) = 0                      THEN 'open'
         WHEN COALESCE(c.n, 0) < s.required_headcount   THEN 'partial'
         ELSE 'filled'
       END AS state
FROM shifts s
LEFT JOIN (SELECT shift_id, count(*) AS n FROM signups WHERE status = 'active' GROUP BY shift_id) c
       ON c.shift_id = s.id
WHERE s.deleted_at IS NULL;
```

- **Extensions:** `btree_gist` (the overlap constraint compares a uuid with `=` and a range with `&&`, which needs it) and `citext`. Enable both in migration 0001 and confirm Supabase allows them before building on them.
- **Checks:** `required_headcount > 0`, `duration_minutes > 0`, `ends_at = starts_at + duration_minutes * interval '1 minute'` (both are stored, and the CHECK stops them disagreeing), `role IN ('coordinator','volunteer')`, `status IN ('active','cancelled')`, and `cancelled_at` set only when status is `cancelled`.
- **Email:** `citext` with a unique index, so `A@x.com` and `a@x.com` are one account.
- **Indexes:** `signups (shift_id) WHERE status = 'active'` for the live count; `signups (volunteer_id) WHERE status = 'active'` for the roster and overlap lookups; `shifts (starts_at)` for the list and alerts; `shift_events (shift_id, created_at)` for the timeline; `program_members (user_id)` for visibility.
- **Foreign keys:** `ON DELETE RESTRICT` everywhere. Nothing cascades, because history must not disappear as a side effect.
- **Event types:** `created`, `updated`, `signup`, `cancellation`, `state_changed`, `closed`, `note`. `from_state` and `to_state` are filled only for `state_changed`.
- **Timestamps:** all `timestamptz`, stored in UTC. The time zone matters only when rendering and when computing "this week".

## 5. Shift lifecycle and the illegal-move catalogue

Only Closed is stored. Open, Partially Filled and Filled are computed from the signup count, and every other move is refused with a named code.

&#91;embedded content: shift states · 3 derived, 1 stored\]

Signup moves a shift right and cancel moves it left. With a required headcount of 1, a single signup goes straight from Open to Filled.

| Action | Rejected when | HTTP | Code |
| --- | --- | --- | --- |
| Sign up | Shift is Filled | 409 | `SHIFT_FULL` |
| Sign up or cancel | Shift is Closed | 409 | `SHIFT_CLOSED` |
| Sign up | Volunteer is not a member of the program | 403 | `NOT_A_MEMBER` |
| Sign up | It overlaps another active signup of the same volunteer | 409 | `OVERLAP` |
| Sign up | Volunteer already holds an active signup for this shift | 409 | `ALREADY_SIGNED_UP` |
| Sign up | Program is archived | 409 | `PROGRAM_ARCHIVED` |
| Sign up or cancel | A volunteer acts for someone else | 403 | `FORBIDDEN` |
| Cancel | Signup is already cancelled | 409 | `ALREADY_CANCELLED` |
| Close | Shift has not ended yet | 409 | `TOO_EARLY_TO_CLOSE` |
| Close | Shift is already Closed | 409 | `SHIFT_CLOSED` |
| Edit shift | Headcount would drop below the active signups | 409 | `HEADCOUNT_BELOW_SIGNUPS` |
| Edit shift | Shift is Closed, or the new time overlaps a signed-up volunteer | 409 | `SHIFT_CLOSED` or `OVERLAP` |
| Any write | Body sets fill state or contains unknown fields | 400 | `VALIDATION` |

Each code maps to one plain-English message in `errors.ts` that includes the numbers, for example "This shift is full: 3 of 3 spots taken." The API returns it as `{ error: { code, message } }`.

## 6. Core transactions: signup, cancel, close

```
BEGIN ISOLATION LEVEL READ COMMITTED
 1. SELECT the shift FOR UPDATE            -- serialises racers for the last spot
 2. Reject if the shift is deleted, closed, or its program is archived
 3. Authorise: a volunteer may only sign up themselves; a coordinator may sign up any member
 4. Reject if the volunteer is not a member of the program
 5. Count active signups in a separate statement after the shift lock is held. Reject if the count is at least required_headcount ("Shift is full").
 6. INSERT the signup  (overlap or duplicate -> mapped error message)
 7. INSERT a 'signup' event, then a 'state_changed' event if the fill state moved
COMMIT
```

**Cancel** follows the same pattern: lock the shift, reject if it's Closed, check the actor, set `status='cancelled'`, and log the events. If the shift went from Filled to not Filled and starts within 3 days, delete its row in `alert_dismissals`, so the alert returns.

**Close** locks the shift, requires `now() >= ends_at`, and sets `closed_at`.

Each reject path returns a domain error with an HTTP status and a message that says why.

### Concurrency and integrity rules

- **Lock the shift row, then count.** Signup, cancel, close and edit start by locking the shift with `SELECT ... FOR UPDATE`. Under Read Committed, the signup capacity query runs as a separate statement after the lock is acquired, so it sees signups committed by the transaction that just released the lock.
- **One clock.** Time comes from a single `now()` helper that is passed into SQL as a parameter. Tests can freeze it, and the 3-day window and the close rule always agree.
- **Fail fast, not hang.** Each transaction sets `lock_timeout` and `statement_timeout` (a few seconds), so a stuck request returns an error instead of holding a connection.
- **Events share the transaction.** The signup row and its `shift_events` rows commit together or not at all. A failed event insert rolls the signup back.
- **Cancel is safe to repeat.** `UPDATE signups SET status = 'cancelled' WHERE id = $1 AND status = 'active' RETURNING *`: no row back means it was already cancelled, so the API answers `ALREADY_CANCELLED`.
- **Editing a shift's time** locks the shift and updates it; the sync trigger on shifts then rewrites `during` on its active signups in the same transaction. The exclusion constraint rejects the edit if any signed-up volunteer would now overlap, and everything rolls back.
- **Close racing a signup** is settled by the same row lock: whichever transaction goes second sees the first one's result.
- **Alert dismissal** uses `INSERT ... ON CONFLICT DO NOTHING`, so two coordinators dismissing at once cannot raise an error.

## 7. Security and access control

The server decides everything; the UI only hides buttons. A volunteer's request is checked at the route, again in the service, and again by how queries are scoped.

| Action | Coordinator | Volunteer |
| --- | --- | --- |
| Create, edit, archive and restore programs | Yes | 403 |
| See programs | All | Own memberships only; others return 404 |
| Add or remove members | Yes | 403 |
| Create, edit and delete shifts; generate a schedule; close a shift | Yes | 403 |
| See shifts, timelines and the dashboard | Everything | Shifts in own programs only |
| Sign up | Any member, for anyone | Self only, in own programs |
| Cancel a signup | Any signup | Own signups only |
| Add a note to a shift | Yes | 403 |
| See alerts | All understaffed shifts | Those in own programs |
| Dismiss an alert; export the roster CSV | Yes | 403 |

- **Passwords:** bcrypt with cost 12. A wrong email and a wrong password return the same message. Limit repeated failures (for example 5 per 15 minutes per email) with a small table, because serverless memory is not shared between requests.
- **Session:** a signed cookie that is `HttpOnly`, `Secure` and `SameSite=Lax`, holding only the user id. The role is loaded from the database on every request, so demoting an account takes effect immediately.
- **CSRF:** every change is a POST, PATCH or DELETE (never GET), and the server checks the `Origin` header against the site's own host.
- **Scoped queries:** one helper, `visibleProgramIds(user)`, is used by every volunteer read, so a forgotten filter cannot leak another program's data.
- **SQL injection:** parameters only. Sort and filter columns come from whitelists, never from string concatenation.
- **Supabase exposure:** turn on Row Level Security for every table with no policies, so the public API key can read nothing. No Supabase keys reach the browser. Check that the app's own server-side connection still works afterwards.
- **Output:** React escapes text, notes render as plain text, and CSV cells that start with `=`, `+`, `-` or `@` get a leading apostrophe.
- **Secrets:** environment variables only, with `.env.local` in `.gitignore`.

## 8. API surface

```
POST /auth/login | /auth/logout      GET /me
GET/POST /programs   PATCH /programs/:id   POST /programs/:id/archive | /restore
GET/POST/DELETE /programs/:id/members
GET /shifts                          <- search, filter, sort, pagination, all in SQL
POST /programs/:id/shifts   GET/PATCH/DELETE /shifts/:id (delete = soft delete)
POST /shifts/:id/signups   DELETE /signups/:id   POST /shifts/:id/close   POST /shifts/:id/notes
POST /programs/:id/schedule/generate   GET /programs/:id/roster.csv
GET /dashboard   GET /alerts   POST /alerts/:shiftId/dismiss
```

Every handler follows the same path: guard (auth, then role, then program access) → zod validation → a service function that runs one transaction → response. A volunteer asking for a program they don't belong to gets a 404, not an empty 200.

### Conventions

- **Errors:** `{ error: { code, message, fields? } }` with 400 for validation, 401 not signed in, 403 wrong role, 404 missing or out of scope, 409 rule conflict, 429 too many login attempts, and 500 for anything unexpected (generic text; the details go to the log with a request id).
- **Success:** 200 with the object, 201 on create, 204 on delete.
- **Shift list parameters:** `q`, `programId`, `state`, `from`, `to`, `sort` (`date`, `start` or `state`), `order`, `page`, `pageSize` (default 20, maximum 50). An unknown value returns 400 instead of silently falling back to a default.
- **Validation:** zod schemas are strict, so a body that contains `fill_state` or any unknown field is rejected.
- **Pagination:** offset pagination is fine at this size. Keyset pagination is the change to name for 100x the data.
- **Health check:** `GET /api/health` runs `SELECT 1` and returns the deployed commit, so you can check the live URL in seconds.

## 9. Feature notes

- **Shift list.** `ILIKE` on program name and location, with filters on program, fill state and date range. Sort by whitelisted columns only (date, start time, fill state via a `CASE` rank), with a stable tiebreaker on `id`. Return `{items, total, page, pageSize}`.
- **Recurring generator.** Loop over matching weekdays, skip excluded dates (reason `holiday`), then use `INSERT ... ON CONFLICT DO NOTHING RETURNING`. No row back means skipped with reason `already_exists`. Do it all in one transaction, cap the range, and return `{created: [...], skipped: [{date, reason}]}`.
- **CSV roster.** Include all members, with zero hours for those who have no signups. Hours are the sum of `duration_minutes` over active signups, divided by 60. Escape fields, and guard against formula injection by prefixing cells that start with `= + - @`.
- **Alerts.** No cron jobs. A shift is understaffed if it isn't closed or deleted, starts within the next 3 days, is Open or Partially Filled, and has no dismissal. The nav badge is just a count query.
- **Dashboard.** Do "this week" in one fixed organisation timezone (an env var such as `Asia/Kolkata`), computed in SQL. The 8-week chart uses `generate_series` with a left join so empty weeks show as zero.

## 10. Judgement calls to settle and document

These are the places where the spec is silent. Pick one answer for each and write it down in `decisions.md`.

- **Deleting shifts:** soft delete (`deleted_at`), because a hard delete would have to cascade into the append-only timeline. Deleting also cancels the shift's active signups, with events, in the same transaction, so a deleted shift can never keep blocking a volunteer's time.
- **"Scheduled time has passed":** use `ends_at`, not `starts_at`.
- **Signing up for a past but unclosed shift:** follow the spec literally and add no extra rule. State and membership checks are the only gates.
- **Removing a member who has upcoming signups:** reject with a message, and make the coordinator cancel those signups first.
- **Archived programs:** no new signups, and their shifts are excluded from alerts.
- **"Open shifts this week":** the literal Open state (zero signups), with Partially Filled shown separately in the breakdown.
- **Alert dismissal:** global (any coordinator dismisses it for everyone), not per coordinator.
- **Editing a shift:** can't lower the headcount below the current signup count, and a time change that causes an overlap is rejected. Closed shifts can't be edited.
- **Roster hours:** count active signups only, including Closed shifts.

## 11. Tests (Vitest, real Postgres)

1. Fill-state derivation (0, some, full).
2. A full shift rejects a signup.
3. Overlap is rejected, including across programs.
4. **Concurrency:** 5 parallel signups for 1 spot, and exactly one succeeds.
5. Cancel re-derives the state, and re-signup is allowed.
6. A Closed shift rejects both signup and cancel, and closing before the time is rejected.
7. Raw SQL `UPDATE` or `DELETE` on `shift_events` throws.
8. Alert dismiss, then reappear on Filled → not Filled within 3 days.
9. A volunteer gets 403 on coordinator endpoints and 404 on other programs' shifts.
10. The generator reports created and skipped correctly, and a re-run creates nothing.

### Test setup and CI

- **Database:** a throwaway Postgres 16 (Docker locally, a service container in CI). Each suite recreates the `public` schema and runs the migrations, because `TRUNCATE` is blocked on `shift_events` by design.
- **Frozen time:** services take their time from `clock.ts`, so tests set "now" instead of waiting.
- **Concurrency test:** use a shift with one remaining spot and five different eligible volunteers. Invoke signup in parallel on five separate database connections with `Promise.allSettled`. Assert exactly one success, four `SHIFT_FULL` errors, and a final active signup count equal to the headcount.
- **GitHub Actions:** one workflow runs the type check, lint and tests on every push, which also puts a visible green check on the repository.
- **What to measure:** the rules (tests 1-10), not line coverage.

## 12. Deployment, traps and release

- **Supabase pooler:** the pooler on port 6543 is in transaction mode, so set `prepare: false`. Run migrations over the direct connection. `FOR UPDATE` works fine in short transactions.
- **Idle pausing:** free tiers may pause or sleep when idle, so check your host's current limits. Open the app before you submit, and mention any wake-up delay in `SUBMISSION.md`.
- **Seed data:** build it relative to today's date, with some shifts inside the next 3 days (some Open, some Partial) so the alerts show something. Re-run the seed shortly before submission and say so in your notes. Include 2 coordinators, about 12 volunteers, 3 programs plus 1 archived, and past shifts, some Closed and some not yet closed.

### Release checklist

1. Create the Supabase project and copy the pooled and direct connection strings. If your network cannot reach the direct host, use Supabase's session-mode pooler string for migrations.
2. Run `npm run migrate`, then `npm run seed`.
3. Confirm Row Level Security is on for every table. It belongs in a migration, not a manual click.
4. Import the repository into Vercel, set the four environment variables and deploy.
5. Pick the Vercel function region closest to the Supabase region, because each request makes several database round trips.
6. Open `/api/health` on the live URL, then sign in as both demo users and walk through every goal.
7. Paste the URLs and demo credentials into `SUBMISSION.md` and commit.

## 13. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| `btree_gist` or `citext` is unavailable or blocked | Check both in the first migration before building anything on top |
| "This week" and "within 3 days" disagree across the app | One `ORG_TIMEZONE`, weeks start on Monday, boundaries computed in SQL and written down in `decisions.md` |
| Pooler quirks break prepared statements or long transactions | `prepare: false`, short transactions, migrations over the direct or session connection |
| Free tier is paused or slow to wake | Open the app shortly before submitting and say so in `SUBMISSION.md` |
| A concurrency bug that only shows under load | The 5-way parallel test runs in CI on every push |
| Docs written from memory at the end | Spend 5 minutes at the end of every session appending to `decisions.md` and `ai-prompts.md` |
| Scope creep | No stretch ideas until goals 1-10 pass their tests and are documented |
| Time lost on UI polish | shadcn/ui defaults, no custom design system |
| Seed data goes stale and the alerts area is empty | Seed relative to today and re-run it before submitting |

## 14. Questions to be ready for

They will ask about specific decisions in your repository, so rehearse these against your own code.

| Question | Be ready to explain |
| --- | --- |
| How do two people not both take the last spot? | `FOR UPDATE` on the shift row, the count re-read after the lock, and test 4 |
| Why derive fill state instead of storing it? | It cannot drift from the signups; the cost is a count in a view |
| Why a database constraint for overlaps instead of an app check? | An app check races between the check and the insert; the constraint is atomic, and `signups.during` is the price |
| How is the timeline immutable even for coordinators? | A trigger rejects UPDATE, DELETE and TRUNCATE, and no endpoint edits events |
| What breaks at 100x the data? | The live count and dashboard aggregates first, then offset pagination and the events table |
| What would you cache first? | A maintained `signup_count` on the shift, updated in the same transaction |
| What did you cut, and why? | The honest contents of your own `plan.md` |
| Which decision did you reverse? | Whatever really happened; do not invent one |

## 15. Docs, filled as you build

- **`architecture.md`:** sections 2, 3, 6 and 8, using the signup flow as the end-to-end request path.
- **`schema.md`:** sections 4, 5 and 9, plus "at 100x the data, the live count query and the dashboard aggregates break first, so add indexes or a cached count".
- **`decisions.md`:** section 10. Log a reversal only if one really happens (a likely candidate is moving fill-state logic from app code into the SQL view). Keep a running log so you can record it honestly.
- **`ai-prompts.md`:** paste the prompts as you use them, including the bad outputs.

* **`plan.md`:** the Work Plan document, rewritten at the end to show what actually happened against it.

## 16. Review: test results, flaws and trade-offs

A first review ran 28 checks in a sandbox. The core rules held, and the same checks confirmed the flaws listed below. Postgres itself was not available there, so everything specific to it is still unverified.

### What was checked

| Area | How | Result |
| --- | --- | --- |
| Fill-state view, partial unique index, append-only trigger, re-signup after cancel | SQLite stand-in with the same logic | Behaves as designed |
| Overlap rule: back-to-back, 1-minute overlap, midnight crossing | Python | Behaves as designed |
| Lifecycle rules under random use | Python model of the service, 200 seeds x 300 operations | No overbooking and no overlapping signups |
| Alert window, week boundaries, daylight saving, CSV | Python | Flaws 5, 6, 7 and 12 below |
| Exclusion constraint, row-lock concurrency, `btree_gist`, `TRUNCATE` trigger, view speed, Supabase pooler | Not run: no Postgres and no network in the sandbox | Unverified; use the early checks below |

### Flaws found

| # | Flaw | Evidence | Fix |
| --- | --- | --- | --- |
| 1 | Deleting a shift leaves its signups active, so the volunteer stays blocked from overlapping shifts | 425 such "ghost" signups across the random runs; 0 once delete also cancels signups | Fixed in section 10. Add test 11 |
| 2 | Editing the headcount can flip a shift between Filled and Partially Filled with no signup or cancel, so no timeline event is written | Raising a headcount from 3 to 5 turned Filled into Partially Filled silently | The edit path writes `state_changed` and applies the alert-reset rule. Add test 12 |
| 3 | `during` was kept in sync in two places (trigger in section 4, service in section 6) | Reading the two sections together | Fixed in section 6: the trigger only |
| 4 | A duplicate signup is also an overlap, so either the unique index or the exclusion constraint can fire first | An identical shift overlaps itself | The service checks for an existing active signup first and returns `ALREADY_SIGNED_UP`; database errors are only the backstop |
| 5 | "Within 3 days" is ambiguous | For a shift on the evening of day 3, a timestamp rule says no and a calendar-date rule says yes | Use calendar days in `ORG_TIMEZONE`: local date from today to today + 3, and the shift has not ended. Log it in `decisions.md`. Add test 13 |
| 6 | "This week" depends on the time zone | A shift at 00:30 IST on Monday lands in the previous week in UTC | Compute every boundary in `ORG_TIMEZONE`, in SQL |
| 7 | The generator can drift an hour across daylight saving if it adds 7 x 24 hours | In New York a 09:00 shift landed at 08:00 | Build each occurrence from the local date and time, then convert to UTC. India has no DST, but the code should still be right |
| 8 | Nothing creates accounts: the brief says people sign in, but no endpoint or seed rule makes users | Gap in sections 4 and 8 | Seed the coordinators and let people register as volunteers only. A new volunteer sees nothing until a coordinator adds them to a program |
| 9 | `COUNT(*) OVER()` returns no rows past the last page, so the total is lost | Reasoning, not run | Run a separate count when a page comes back empty |
| 10 | Search text containing `%` or `_` acts as a wildcard in `ILIKE` | Reasoning, not run | Escape both before the query |
| 11 | Serverless functions can exhaust the database connection limit | Reasoning, not run | Set the client's `max` to 1 per function on the pooled URL |
| 12 | The CSV guard adds an apostrophe to legitimate names that start with + or - | Confirmed | Accept it and document it |

### Trade-offs we are making

| Choice | What it buys | What it costs | Revisit when |
| --- | --- | --- | --- |
| Fill state derived in a view | Cannot drift or be set by hand | A count on every read; the grouped subquery may not take filters down, so big lists can be slow | Lists reach thousands of shifts: use a LATERAL count or a maintained counter |
| Hand-written SQL with `postgres` instead of an ORM | Every rule is visible and explainable in the interview | More boilerplate, no generated types, slower plain CRUD | Time runs short: use an ORM for CRUD only and keep SQL for the rules |
| Events written by the service, not by triggers | The actor and a clear description are known | A write that bypasses the service leaves no timeline entry | A second writer appears |
| Immutability by trigger, not by a restricted database role | Works with Supabase's default role in minutes | The table owner could disable the trigger | Add an `app` role with no UPDATE or DELETE on events |
| Soft delete for shifts | History survives | Every query must filter deleted rows (the view does) | A purge job if storage ever matters |
| A copy of the shift's time window on each signup | Overlap prevention is atomic across programs | An extra column and a sync trigger | The overlap rule changes |
| One organisation time zone | Correct, simple weeks and alert windows | No multi-region support | A second organisation appears |
| One global alert dismissal | Matches "a coordinator can dismiss" | One coordinator hides it for everyone | Per-coordinator dismissal is needed |
| Next.js on Vercel as one app | One deploy, no sleeping server | Serverless connection limits; logic sits beside the UI framework | Move the services into a standalone Node API |
| Offset pagination | Simple, matches page numbers | Slow at deep pages | Keyset pagination at 100x |
| Rules stricter than the brief (archived programs refuse signups, members with upcoming signups cannot be removed, closed shifts cannot be edited) | Prevents bad states | A reviewer expecting the literal brief may disagree | Log each in `decisions.md` and flip it if challenged |
| Anyone may be signed up for a past, unclosed shift | Coordinators can backfill hours | A volunteer can sign up for a shift that already ended | Block volunteers (not coordinators) once a shift has started |
| Free tiers only | Zero cost | Supabase pauses idle projects; usage limits apply | Open the app before submitting and say so in `SUBMISSION.md` |

### Early checks for what could not be run here

1. Enable `btree_gist` and `citext` on Supabase and create the exclusion constraint.
2. In two sessions, insert overlapping signups for one volunteer at the same moment. The second must fail with `23P01`.
3. Insert a duplicate active signup, note which error code comes back, and confirm the service pre-check catches it first.
4. Run the 5-way concurrency test through the pooled connection string.
5. Confirm that `UPDATE`, `DELETE` and `TRUNCATE` on `shift_events` all fail.
6. Seed about 5,000 shifts and run `EXPLAIN ANALYZE` on the list query with a program filter. If the view scans every signup, switch to a LATERAL count.
7. Confirm the `ends_at` CHECK is accepted. A generated column would likely be rejected, because timestamp plus interval is not immutable.
8. Turn on Row Level Security and confirm the app still reads and writes.
