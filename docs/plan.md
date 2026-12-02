# Plan

## Build order

The [original work plan](../Volunteer%20Scheduling%20%E2%80%94%20Work%20Plan.md) defined the phases. I started with a repeatable build and tested PostgreSQL constraints before adding pages. Accounts, memberships and shift management came next because signups depend on all three. Discovery, reporting and alerts followed once the lifecycle produced reliable data. Demo seeding and live verification came last.

The checkpoints below record the order as it happened. References to the next step describe the state at that checkpoint.

1. Reviewed the assignment and blueprint first. I clarified where the scheduling rules are enforced and how two concurrent signups compete for the last spot.
2. Built the minimal Next.js app and verified that the production build served the home page. That gave me a working baseline before adding tooling.
3. Added Tailwind and shadcn/ui, then Vitest, Zod and Postgres.js. I verified the UI tooling and test runner, checked strict input validation, and initialized the database client with a placeholder URL.
4. Added the password-hashing and session-signing dependencies and the environment template. I verified both Supabase poolers over TLS and implemented the shared database client, clock and error response helper. The scheduling integration tests are still planned.

5. Built and verified the database foundation. I applied all five migrations to Supabase, checked the hosted app and API roles, and ran the five-way capacity check through the transaction pooler. The duplicate pre-check and end-to-end capacity test will follow the signup service in Phase 5.

6. Started Phase 2 with the volunteer registration service. I verified the password hash, the fixed role, and duplicate email handling. Sign-in and its database-backed rate limit are next.

7. Completed Phase 2 with registration, sign-in, signed sessions, current-role checks, and origin validation. I verified the coordinator seed locally, applied the rate-limit migration to Supabase, and tested the production auth endpoints. Program services and membership workflows come next.

8. Started Phase 3 with program creation, editing, archive, restore, and membership-scoped lists. I verified the endpoints and checked that archiving preserves shifts and membership rows. Membership management comes next.

9. Added coordinator-only membership management and verified the removal rule on PostgreSQL, including the shift-end boundary and a concurrent signup transaction fixture. The volunteer programs view comes next.

10. Added the volunteer My Programs view using the existing session and membership checks. I verified the signed-out, populated, archived, and empty states. The remaining Phase 3 screens cover navigation, accounts, and coordinator program management.

11. Added shared navigation and standalone account pages. I verified volunteer registration, error feedback, role-aware sign-in, and sign-out. The coordinator program and member screens remain in Phase 3.

12. Added the coordinator Programs screen for creation, editing, archive, and restore. I verified the role guard, the workflows in the browser, and keyboard focus after archive and restore. Program detail and member management are next.

13. Finished Phase 3 with program details and coordinator member management. I verified volunteer access to their own programs, coordinator roster changes, and the removal safeguard. Shift creation and its first timeline event come next.

14. Started Phase 4 with coordinator shift creation and a shift list on the program page. PostgreSQL checks covered duplicate requests, time conversion, and rollback when the creation event fails. Shift editing comes next.

15. Added shift editing and verified the headcount, closure, and overlap rules. The edit records any fill-state change and resets the dismissal when a Filled shift becomes understaffed within the alert window. Shift deletion comes next.

16. Completed Phase 4 with soft deletion and cancellation events. A full browser walkthrough verified shift creation, editing, and deletion. PostgreSQL checks covered the shift constraints and deletion rollback. The signup transaction starts Phase 5.

17. Started Phase 5 with the signup API. Five separate PostgreSQL connections competed for the last spot and produced one successful signup. I verified role and membership checks, overlap errors, and timeline rollback. Signup cancellation comes next.

18. Completed Phase 5 with cancellation, closure, and a shift details page for both roles. The browser walkthrough covered the live roster and Closed state. The database checks covered the illegal moves, concurrent signup capacity, alert reset, and timeline rollback. Server-side shift discovery comes next.

19. Started Phase 6 with the server-side shift listing. I verified local date boundaries, volunteer scope, and the match count on an out-of-range page. The discovery screen comes next.

20. Added the Shifts screen for both roles with URL-based filters. I verified the result count across pages, the filter reset, and scoped program options. Shift history and coordinator notes come next.

21. Completed Phase 6 with a read-only shift timeline and coordinator notes. I verified event order, membership scope, validation, and plain-text rendering in the production build. Recurring scheduling starts Phase 7.

22. Started Phase 7 with the recurring schedule API. I verified local-time generation, holiday and duplicate reports, and rollback on an event write failure. The scheduling form comes next.

23. Added the recurring schedule form on active program pages for coordinators. I verified the created and skipped report, repeat generation, validation, and program access in Chrome. The roster CSV export comes next.

24. Completed Phase 7 with the coordinator roster CSV. I verified signup totals, CSV formatting, program scope, and the browser download. Phase 8 starts with the alert query.

25. Started Phase 8 with the alert API and a shared local-date rule for reading alerts and resetting dismissals. I verified the day boundaries, membership scope, and signed-out access. Dismissal and the badge count come next.

26. Added coordinator dismissal and the role-scoped count for the navigation badge. I verified that a cancellation on a Filled shift restores the alert and count for both roles. The dashboard queries come next.

27. Added the dashboard endpoint with weekly totals, both breakdowns, and eight weeks of signup counts. I verified reporting boundaries and role scope. The Alerts page and navigation badge come next.

28. Completed Phase 8 with the signed-in Dashboard and Alerts page. I verified both roles in Chrome, including the badge changing after dismissal and cancellation. Phase 9 starts with the demo seed data.

29. Started Phase 9 with a date-relative demo seed. I verified that a fresh database supports both demo roles and that reseeding preserves existing account details, edits, and timeline history. The blueprint safeguard review comes next.

30. Reviewed the blueprint’s recorded failure cases and safeguards against PostgreSQL and the production build. I added a regression for table and view access. The larger query benchmark comes next.

31. Ran query plans for shift discovery and the dashboard on a 5,000-shift PostgreSQL fixture. I compared two signup-history queries and kept the faster date-filtered version. The error-message review comes next.

32. Completed Phase 9 with the error-message review. I clarified the recovery steps for scheduling conflicts and sign-in limits, and verified that the API points to the end-date field when a recurring range is invalid. Deployment comes next.

33. Started Phase 10 with the hosted release checks. GitHub CI passed on `b8262da`, both Supabase poolers connected, and all six migrations and nine row-level security settings were verified. The local production build passed `/api/health` against Supabase.

34. Verified the first Vercel deployment. The public landing and sign-in pages loaded, and the Vercel dashboard confirmed `b8262da` as the production source. The live health check failed while the Production environment listed no project variables.

35. Verified the redeployment in the browser. The public landing and sign-in pages loaded, and the live health check returned `status: ok` and the full SHA for `b8262da`. The hosted database had no demo accounts at this check.

36. Seeded the hosted database and verified two coordinators, twelve volunteers, four programs, and fourteen shifts. Both demo roles signed in and out on Vercel and received correctly scoped dashboard and alert data. The health endpoint reported `d2d9e7e`.

37. Verified all ten goals against the production API and rendered pages on `d2d9e7e`. The walkthrough ended with both test programs archived, no test memberships or upcoming signups, and the original reviewer fixture counts confirmed.

38. Completed Phase 10 after switching the Vercel function region to Mumbai and verifying the production redeploy. `/api/health` returned `status: ok` on `d2d9e7e`. Both demo roles signed in, loaded their dashboards in Mumbai, and signed out. Submission documentation comes next.

39. Refined the signed-in UI after observing it in the browser. Added role-specific entry, prioritised the coordinator's staffing alerts and the volunteer's next shift, and made shift creation and newly created programs easier to find. Each dashboard card now links to its matching records in the local revision.

40. Rechecked the brief against the completed workflows and documentation. The live demo still worked for both roles on `3cbf152`. The strict review found that the CSV excludes former members with recorded signup hours and that the hosted sample schedule only ran through December 5 at the time of the check. [README audit](../assessment/readme-compliance.md)

41. Extended the roster CSV to keep qualifying signup hours after a volunteer leaves a program. Verified the download from an archived program, a zero-hour current member, and recurring schedule results for a created slot, a holiday, and a duplicate.

42. Added an iCalendar export for confirmed upcoming bookings and a waitlist for filled shifts. The local Playwright walkthrough covered joining, a cancellation, a priority offer, a claim and a calendar download. The final suite passed 51 tests against disposable PostgreSQL.

43. Applied migration `0007_shift_waitlist.sql` to hosted Supabase before deploying the feature build. Refreshed the demo seed and verified the Vercel release `cafd643` with both demo accounts. The reviewer volunteer could download a calendar event and open a filled shift with a waitlist action. [Release evidence](../assessment/readme-compliance.md)

## Phase 10 deployment settings

- Vercel Functions run in Mumbai (`bom1`), matching the Supabase region (`ap-south-1`). The health and dashboard responses confirmed `bom1` after the redeploy. [Vercel region list](https://vercel.com/docs/regions) · [Vercel request routing](https://vercel.com/blog/life-of-a-vercel-request-navigating-the-edge-network#practical-example)
- Set `DATABASE_URL`, `SESSION_SECRET`, and `ORG_TIMEZONE` for the production app. Keep `DIRECT_URL` in the local environment for migrations and seed commands. The running app uses the transaction pooler.
- Run `npm run migrate` against the configured `DIRECT_URL` before deploying code that reads a new table or view. The migration runner records applied filenames and skips them on later runs. Run `npm run seed` against the verified demo database when the reviewer schedule needs refreshing.
- Verify that the live `/api/health` response reports the deployed Git SHA through `VERCEL_GIT_COMMIT_SHA`. Then sign in as both demo roles and follow the live walkthrough. [Vercel system environment variables](https://vercel.com/docs/environment-variables/system-environment-variables)

### Phase 10 live walkthrough

| Goal | Production check on `d2d9e7e` |
| --- | --- |
| 1. Accounts and roles | Both demo roles signed in. A volunteer could neither create a program nor query shifts outside their program scope. |
| 2. Programs | A coordinator created and edited a program, archived it, confirmed its shift remained, and restored it to the default list. |
| 3. Shift management | A new shift appeared on the program page, accepted edits, and was unavailable after soft deletion. |
| 4. Shift lifecycle | All four states appeared. The app rejected extra signups, cross-program overlap, cancellation by another volunteer, early closure, and signups or cancellations after closure. |
| 5. Membership | A nonmember's signup was refused. A coordinator added the volunteer, who then signed up. Removing a member with an upcoming signup was refused. |
| 6. Shift discovery | Program and location search, combined filters, and all three sorts passed. The rendered page showed one result and the three-result total. |
| 7. Schedule and roster | The recurring report showed one creation, one holiday, and one existing slot. The coordinator's CSV included zero hours, active hours, and hours on a Closed shift. |
| 8. Dashboard | Both roles saw four weekly totals, breakdowns by state and program, and eight weeks of signups including zero weeks. |
| 9. Timeline | The shift page rendered creation, attributed signups and cancellations, state changes, and a coordinator note. The timeline had no edit or delete controls. |
| 10. Alerts | Dismissal hid the alert for both roles and reduced the badge. Cancelling a signup on a Filled shift restored the alert and badge. |

## Phase 9 safeguard review

The integration suite ran against disposable PostgreSQL 16.16. The earlier Supabase checks are recorded in the [database decisions](decisions.md#phase-1-database-checks).

### Blueprint section 16

| Recorded issue | Evidence |
| --- | --- |
| 1. Deleted shifts retained active signups | The deletion test verified cancellation, preservation of history, and a new signup in the freed time window. |
| 2. Headcount changes skipped history and alert reset | Editing a Filled shift recorded the transition to Partially Filled and cleared the dismissal through local day three. |
| 3. Two paths maintained the signup window | The migration owns the window update. The shift edit tests verified shared boundaries and rollback on a conflict. |
| 4. Ambiguous duplicate signup errors | The service returned `ALREADY_SIGNED_UP` even after the shift filled. The database still enforced overlap and capacity tests exercised five separate connections. |
| 5. Ambiguous three-day window | Alerts tests covered local day three, the start of day four, the exact end time, and reappearance after cancellation. |
| 6. UTC week boundaries | The dashboard test checked Monday and Sunday in `ORG_TIMEZONE`, including a local Monday that fell on Sunday in UTC. |
| 7. Recurring starts across daylight saving | The generator test kept the local clock time across the New York offset change and rejected a nonexistent start. |
| 8. Account provisioning | Registration creates volunteers. The disposable seed provided both demo roles, and a volunteer without memberships received empty results. |
| 9. Total lost on an empty result page | The shift discovery test kept the full filtered count even when the requested page was beyond the last page. |
| 10. Search wildcard characters | The integration test verified that `%` and `_` in search text match literally. |
| 11. Database connection limits | The app uses `max: 1` with prepared statements disabled. The hosted concurrency check for the application service belongs to deployment verification. |
| 12. Apostrophe in CSV names | The export test verified the formula guard and valid CSV quoting. Decision 19 records how the prefix affects names. |

### Blueprint section 7

| Safeguard | Evidence |
| --- | --- |
| Passwords and sign-in limits | Cost-12 bcrypt, the same error for incorrect credentials, and the case-insensitive five-failure limit passed on PostgreSQL. |
| Session and role checks | Tests verified the signed cookie attributes, expiration, and role changes with the same cookie. |
| Request origin | All mutation routes use the shared response helper. Existing tests verified rejection of missing or mismatched origins. |
| Program scope | The program helper and query-level membership checks scope volunteer data. Integrations cover direct-ID reads, search, shift history, alerts, the dashboard, and roster export. |
| SQL inputs | Bound values and predefined sort fragments handle user inputs. The raw migration runner executes numbered SQL files from the repository. |
| Database access | The new regression checks RLS on all nine project tables, the absence of public-schema policies, and caller permissions on `shift_status`. A disposable non-owner reader with explicit read grants saw zero rows. Both app roles could still read scoped data through the production build. |
| Text and CSV output | Shift notes use React text rendering. The roster regression covers commas, quotes, line breaks, and leading formula characters. |
| Environment values | Git ignores private environment files. The production client JavaScript contained neither the synthetic session secret nor the disposable database connection string. |

## Working budget

The assignment suggests about 12 hours of work. The allocations below describe the intended sessions. Actual elapsed time was not logged, so there is no reliable overall total or session-by-session comparison.

| Work | Budget allocation | Actual time |
| --- | ---: | --- |
| Blueprint review, scaffold and initial tooling | 2 h | Untracked |
| Finish Phase 0, verify connectivity and build the database foundation | 2 h | Untracked |
| Authentication, roles, programs, memberships and shift management | 2 h | Untracked |
| Signup, cancellation, closure, timeline and real PostgreSQL rule tests | 2 h | Untracked |
| Shift discovery, recurring schedules, CSV export, alerts and dashboard | 2.5 h | Untracked |
| Seed data, deployment verification and submission | 1.5 h | Untracked |
| **Total** | **12 h planned** | **Untracked** |

## Scope decisions

The core ten goals took priority. Calendar downloads and a shift waitlist followed after the core workflow and document review. Reminders, attendance tracking and the other stretch ideas were deferred. The dashboard uses a CSS signup chart, and the roster reports scheduled signup hours in three CSV columns.

## UI/UX blueprint follow-through

The UI release pass covers the role-aware interface and all eleven findings from the initial UI audit. The integration suite and browser checks exercised all ten feature areas. The final hosted check used `cafd643`, with the calendar and roster downloads and a filled shift for the waitlist.

The isolated measurements support keeping the current query structure for the demo. Revisit broad search, exact totals and dashboard history if real program data approaches the larger fixture size. Program shifts, roster and timeline remained complete in the dense mobile check. Measure representative hosted traffic before introducing additional caching or pagination.

Review the runtime role grants and policies in a separate hosted preview before changing production credentials. The current session expires after seven days, sign-out clears the device cookie and active role and membership checks read the database. A future cleanup job can expire login-attempt rows after 30 days, in batches, by `window_started_at`. Verify the 15-minute failure window and row counts before enabling a job. Production revocation requirements and actual retention volume remain review items.
