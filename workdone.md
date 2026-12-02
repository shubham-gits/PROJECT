# Work done

## 1. Repository and blueprint review

- Read the assignment brief, planning documents, CLAUDE.md, and submission templates.
- Confirmed that the repository contained the assignment and planning material. The app scaffold and migrations were still ahead.
- Identified gaps in concurrent scheduling, database responsibilities, lifecycle behavior, and verification. PostgreSQL and hosted connectivity remain unverified.

## 2. Clarify scheduling rule ownership

- Updated the Build Blueprint introduction and section 4 to match the transaction design in section 6. PostgreSQL enforces data constraints and derives fill state. Application services enforce permissions, membership, capacity, and lifecycle rules, and write timeline events with the corresponding change.
- Recorded the prompts and their outcomes in docs/ai-prompts.md.
- Compared the revised wording with the original draft and checked the prompt and work logs for accuracy. This checkpoint is ready for review.

## 3. Define how concurrent signups claim the last spot

- Specified Read Committed for signup. Lock the shift row first, then count active signups in a separate statement so the count sees the previous transaction's committed signup.
- Clarified the five-connection test. It checks for one success, four SHIFT_FULL errors, and a final count equal to capacity.
- Reviewed the transaction instructions against the test description. Running the test requires the PostgreSQL migrations and test environment.

## 4. Scaffold the Next.js app

- Added a minimal Next.js App Router app with strict TypeScript. The root layout defines document metadata and the home route renders the project heading.
- Added npm scripts for development, production build, and startup. The lockfile pins the resolved dependency versions. The generated Next.js type declaration stays out of version control.
- Verified that the production build passed TypeScript and prerendered the home route. Started the build locally and confirmed that the home route returned HTTP 200 with the Volunteer Scheduling heading.

### Reproduce the checkpoint

Run these commands from the project root with a Node.js version supported by `package.json`.

    npm ci
    npm run build
    npm run start

Open the local URL printed by Next.js. The home page should display Volunteer Scheduling. For development, run npm run dev instead.

## 5. Integrate Tailwind CSS

Added Tailwind CSS 4 through PostCSS and used it for spacing and typography on the starter page. Verified that the production build succeeds and serves the compiled utility styles.

## 6. Set up shadcn/ui

Initialized shadcn/ui with the neutral Radix Nova preset. Verified that the production build compiles the theme and that the CLI resolves the expected component path.

## 7. Set up Vitest

Added Vitest and verified the shared class-merging helper with `npm test`. The production build passed.

## 8. Set up Zod

Added Zod 4 and verified strict validation with a smoke check. The existing test suite and production build passed.

## 9. Add the PostgreSQL client

Added Postgres.js and verified client initialization and shutdown with the blueprint’s pool settings. The test suite and production build passed.

## 10. Add bcryptjs

I added bcryptjs for password hashing and verified the blueprint’s cost of 12 with a smoke check. The test suite and production build passed.

## 11. Add jose for signed sessions

I added `jose` for signed sessions and verified token signing and signature checks with a smoke test. The test suite and production build passed.

## 12. Add the environment variable template

I added the environment template and verified that Node can parse all four settings. The credential fields are blank in the template.

## 13. Verify both Supabase poolers

I verified both Supabase poolers with a read-only `SELECT 1` over verified TLS using Supabase’s root CA.

## 14. Implement the shared database module

I added the shared database client and transaction helper. I verified concurrent reads and rollback recovery against the Supabase transaction pooler. The test suite and production build passed.

## 15. Add the shared clock

I added a shared clock and verified that tests can set and advance the time. The test suite and production build passed.

## 16. Add shared error handling

I added shared error codes and HTTP response handling. I tested a scheduling conflict, field-level validation errors, and the generic response for unexpected failures.

## 17. Add the database health endpoint

I added `GET /api/health` and verified that it queries Supabase and returns the deployment commit when available. I also checked that invalid database configuration returns a generic error and request ID.

## 18. Configure GitHub Actions CI

I configured GitHub Actions to provision PostgreSQL 16 and run lint, type checking, and tests. All local checks passed.

## 19. Verify the first hosted CI run

I verified the first hosted CI run on `main`. PostgreSQL 16 started successfully, and lint, type checking, and tests passed.

## 20. Add migration 0001 for accounts and memberships

I added migration `0001` and verified the account and membership constraints on PostgreSQL 16.

## 21. Add migration 0002 for shifts

I added migration `0002` and verified the shift constraints and slot reuse on PostgreSQL 16.

## 22. Add migration 0003 for signups and overlap prevention

I added migration `0003` and verified overlap prevention, cancellation and re-signup, and shift time updates on PostgreSQL 16.

## 23. Add migration 0004 for the shift timeline and alert dismissals

I added migration `0004` and verified the append-only timeline and alert dismissal rules on PostgreSQL 16.

## 24. Add migration 0005 for shift status, indexes, and row-level security

I added migration `0005` and verified the shift status view, indexes, and row-level security on local PostgreSQL 16.

## 25. Add the migration runner

I added `npm run migrate` and verified ordered application, safe reruns, concurrent execution, and rollback on local PostgreSQL 16.

## 26. Verify the database foundation

I ran the Phase 1 database checks on local PostgreSQL 16.16 and applied all five migrations to Supabase PostgreSQL 17.12. I verified hosted row-level security and the five-connection capacity check, then removed the synthetic hosted rows.

I switched the shift status view to an indexed per-shift count after measuring the grouped query. I recorded the benchmark and the checks that still need the signup service in the decision log.

## 27. Start Phase 2 with volunteer registration

I added the volunteer registration service and the `EMAIL_IN_USE` response. I verified cost-12 bcrypt hashes, case-insensitive duplicate handling, and the fixed volunteer role on local PostgreSQL 16. The new tests reject attempts to supply a role or a password that bcrypt would truncate. Lint, type checking, and all seven tests passed.

## 28. Add sign-in and database-backed rate limiting

I added bcrypt verification with the same response for an incorrect password or unrecognized email. I verified five failures per address in a 15-minute window, including case variants and the exact time the window resets. I applied migration `0006` to Supabase and verified that the app could read and write the counter while API roles could see no rows. The hosted probe was rolled back.

## 29. Add signed sessions and access guards

I added the registration, login, logout, and profile routes. The signed session cookie carries the user ID and expiry. I verified cross-site write rejection, expiry, logout, and immediate role changes. The guard tests returned 403 for a volunteer attempting coordinator access and 404 for a program outside their membership.

## 30. Verify Phase 2 and seed coordinators locally

I added the seed script and verified that two coordinator accounts are created on local PostgreSQL. Rerunning the script preserves their existing hashes. Lint, type checking, all 12 tests, and the production build passed. I also verified the auth routes over HTTP in the production build using `localhost` and `127.0.0.1`.

## 31. Start Phase 3 with program management

I added the program list and coordinator routes for creating, editing, archiving, and restoring programs. Default lists hide archived programs, and volunteer lists stay within the user's memberships. I verified that archive and restore preserve shifts and membership records and that repeating either action preserves the recorded timestamps.

Lint, type checking, all 15 tests, and the production build passed. I exercised the program endpoints over HTTP with a disposable PostgreSQL 16 database.

## 32. Add program membership management

I added coordinator-only routes to list, add, and remove members. Coordinators add volunteers by case-insensitive email. I verified that an active signup in the same program blocks removal until its shift ends and that removal preserves existing signup records.

I used two PostgreSQL connections to verify that removal waits on the membership row and checks signups again after the other transaction commits. Lint, type checking, all 18 tests, and the production build passed. I exercised the member endpoints over HTTP, including removal after a cancellation.

## 33. Add the volunteer My Programs view

I added My Programs and connected it to the existing login and logout endpoints. The server reads the current volunteer session and reuses the membership-scoped program list. Active programs appear by default, and volunteers can include their own archived programs.

I verified the sign-in, archive filter, empty list, and sign-out in the browser using disposable fixture accounts. I also checked that signed-out visitors and coordinators receive no program data from the page. Lint, type checking, all 18 tests, and the production build passed.

## 34. Add shared navigation and account pages

I added standalone sign-in and volunteer registration pages with shared navigation. Successful registration leads to sign-in. Volunteers land in My Programs, and coordinators land on the home page. Signed-out visitors opening My Programs are sent to sign-in.

I verified registration, incorrect-password feedback, both role destinations, and sign-out in the browser on disposable PostgreSQL. Lint, type checking, all 18 tests, and the production build passed.

## 35. Add the coordinator Programs screen

I added the coordinator’s Programs screen and made it their sign-in destination. Coordinators can create and edit programs, archive them, and restore them from the Archived list. I verified the coordinator guard and both redirect paths.

Production verification exposed a 400 on an empty archive request. I fixed empty-body handling for archive and restore and added coverage to the program tests. I verified all four actions in the browser and checked that keyboard focus returns to the selected filter after a program moves between lists. Lint, type checking, all 18 tests, and the production build passed.

## 36. Add program detail and member management

I linked both program lists to the program detail page. Volunteers can read the details of their own programs, and requests outside their memberships return 404. Coordinators can view the roster, add volunteers by registered email, and remove members after confirming.

I verified both roles in the browser on disposable PostgreSQL. I added and removed a volunteer, checked that focus returned to the email field after removal, and verified that an upcoming active signup blocked removal and displayed the reason. Lint, type checking, all 18 tests, and the production build passed.

## 37. Create shifts and record their first timeline event

The coordinator can enter a date, start time, duration, location, and headcount on the program page. The shift list shows the schedule and derived fill state to coordinators and program members.

The service reads the start time in the organization’s time zone and computes the end from the duration. It writes the shift and its `created` event together. Production HTTP checks on disposable PostgreSQL verified coordinator-only creation, validation, scoped reads, and a single successful creation when duplicate requests raced. A forced event insert failure rolled back the shift. Lint, type checking, all 18 tests, and the production build passed.

## 38. Edit shifts and preserve signup history

Coordinators can edit a shift from its program page. The service rejects edits to Closed shifts, reductions below the active signup count, and time changes that would overlap another signup. A successful edit records `updated` and also records `state_changed` when the fill state moves.

Browser checks covered a rejected headcount and a successful edit that moved a shift from Filled to Partially Filled. PostgreSQL tests covered rollback after an overlap, adjacent shifts sharing a time boundary, and the alert reset through local day three. Lint, type checking, all 20 tests, and the production build passed.

## 39. Soft-delete shifts and complete Phase 4

Coordinators can create, edit, and delete shifts from the program page. Deletion hides the shift, cancels its active signups, and records a cancellation event for each one in the same transaction. A Closed shift with active signups is protected so its completed commitments stay intact. Program members see the schedule within their memberships.

Browser verification covered creation, editing, cancelling a delete confirmation, deleting with active signups, and the server error shown when another tab had already deleted the shift. Keyboard focus returned to the shift list after deletion. PostgreSQL checks verified the duration, headcount, and end-time constraints, rollback if a cancellation event fails, and reuse of a deleted shift's time slot. Lint, type checking, all 24 tests, and the production build passed.

## 40. Start Phase 5 with the signup transaction

The signup API lets volunteers sign themselves up and coordinators sign up volunteers who belong to the program. It locks the shift before counting active signups, keeps membership and archive checks stable during the write, and records the signup and any fill-state change together. It returns separate errors for a duplicate signup, a full shift, and a time conflict.

Five separate database connections waited on the same shift lock. One took the last spot and four received `SHIFT_FULL`. Tests also verified both fill-state transitions, overlap across programs, and rollback when a timeline write fails. Both roles passed production HTTP checks. Lint, type checking, all 27 tests, and the production build passed.

## 41. Complete Phase 5 with cancellation, closure, and shift details

The shift detail page shows the fill state and live signup count. Volunteers can sign up or cancel their own spot. Coordinators can manage the roster and close a shift once it ends. The server scopes shift details to program membership and returns each volunteer's own signup.

Cancellation preserves the original record, writes the actor to the timeline, and clears a previous dismissal if a Filled shift becomes understaffed in the alert window. Closure keeps the roster and blocks further signups, cancellations, and edits. Both actions write fill-state changes in the same transaction.

The browser walkthrough covered both roles, live fill-state changes, the early-close error, and the locked roster after closure. PostgreSQL checks covered the exact end-time boundary, repeat cancellation, the local alert window, append-only history, and rollback on event failure. The five-connection signup race still passed. Lint, type checking, all 31 tests, the production build, and production HTTP checks passed.

## 42. Start Phase 6 with server-side shift discovery

The shift listing API searches program names and locations, filters by program, fill state, and local start date, and sorts and pages the matches in PostgreSQL. The response carries the total for the filtered results. General searches show active programs, and an explicit program filter can include an archived program within the caller’s access.

PostgreSQL tests covered literal wildcard characters, both local midnight boundaries, all fill states, stable ordering, and the total on an out-of-range page. Production HTTP checks verified authentication, volunteer scope, and strict parameter validation. Lint, type checking, all 34 tests, and the production build passed.

## 43. Add the shift discovery screen

The Shifts page is available to coordinators and volunteers. It uses the server-side query for keyword search, program and fill-state filters, the local date range, sorting, and pagination. Each result links to the shift details. The URL keeps the applied filters, and paging preserves them and the total match count.

I verified the combined filters, both pages of a 12-result search, and membership-scoped results and program options in the browser. Testing caught dropdowns retaining their display values after a reset. Clear filters now resets results and controls, including edits that have not been applied. Production HTTP checks covered date validation, an empty result, and recovery from an out-of-range page. Lint, type checking, all 34 tests, and the production build passed.

## 44. Complete Phase 6 with the shift timeline

Shift details show all seven event types in chronological order, with the actor, time, affected volunteer, or fill-state transition as applicable. Coordinators can append plain-text notes, including after closure. Volunteers can read the timeline of shifts in their programs.

I verified both roles in the browser, including note validation, multiline rendering, and the absence of edit and delete controls. PostgreSQL tests verified all seven event types and their order. Production HTTP checks covered membership scope, coordinator-only note creation, and escaped note text. Lint, type checking, all 35 tests, and the production build passed.

## 45. Start Phase 7 with recurring shift generation

The coordinator-only endpoint generates one shift per matching weekday across an inclusive range of up to 366 days. It reports newly created shifts and skips for holidays or occupied slots. Weekly occurrences keep the requested local start time across daylight saving changes. The same transaction writes each new shift and its creation event.

PostgreSQL tests covered holiday and duplicate reports, repeat runs, reuse of a deleted slot, the daylight saving transition, and rollback if a creation event fails. The production HTTP checks verified the endpoint, including coordinator access and the created and skipped dates. Lint, type checking, all 38 tests, and the production build passed.

## 46. Add the recurring schedule form

Coordinators can generate weekly shifts from an active program page. The form takes an inclusive date range, a weekday, a start time in the organisation’s time zone, duration, location, headcount, and optional holiday dates. The report links to each created shift and gives a reason for every skipped date. The shift list refreshes after creation, and the form keeps its values for corrections or repeat runs.

I verified the form in Chrome against the production build with disposable PostgreSQL data. The walkthrough covered a holiday, an existing shift, a repeat run, validation errors, a range with no matching dates, mobile layout, and visibility for volunteers and archived programs. Lint, type checking, the production build, and all 38 tests passed.

## 47. Complete Phase 7 with the roster CSV export

Coordinators can download the program roster from the Members section. The export includes every current member and their total hours from active signups, including Closed shifts. It shows zero hours for members without signups. The CSV escapes quotes, commas, and line breaks and prefixes formula-like text cells with an apostrophe.

PostgreSQL tests covered Closed shifts, cancellations, other programs, former members, zero hours, CSV escaping, and access. I verified the download and its contents in Chrome and repeated the recurring schedule walkthrough against the production build. Lint, type checking, all 39 tests, and the production build passed.

## 48. Start Phase 8 with the understaffed alert query

The alerts API lists Open and Partially Filled shifts that start today through local day three and are still upcoming or in progress. Coordinators see eligible shifts across active programs. Volunteers see eligible shifts in their own programs. A stored dismissal hides the shift for both roles.

PostgreSQL tests covered both local-midnight boundaries, the exact shift end time, all fill states, archived and deleted records, and membership scope. Existing tests verified that editing or cancelling still clears a dismissal under the same window rule. Production HTTP checks covered both roles and signed-out access. Lint, type checking, all 40 tests, and the production build passed.

## 49. Add global alert dismissal and the badge count query

The coordinator dismissal endpoint records one dismissal per eligible shift. The list and badge count use the same filters for the local date window, fill state, archive status, program membership, and dismissals.

The alert lifecycle test verified that both roles lose the alert after dismissal and see it again when cancellation makes a Filled shift understaffed. It also checked repeat requests, a shift outside the window, coordinator permissions, and the same-origin requirement. Lint, type checking, all 41 tests, and the production build passed.

## 50. Add the weekly dashboard query and signup history

The dashboard API returns the four weekly totals, breakdowns by fill state and program, and one signup count for each of the past eight weeks including the current week. `generate_series` supplies each Monday and the left join fills empty weeks with zero.

The PostgreSQL test covered the local Monday and Sunday boundaries, a prior-week shift closed this week, cancelled signups, and program scope. Production HTTP checks verified the payload for a coordinator, a program member, and a volunteer without memberships. Lint, type checking, all 42 tests, and the production build passed.

## 51. Complete Phase 8 with the Dashboard and Alerts screens

Both roles land on the Dashboard after sign-in. The page shows the weekly totals, breakdowns by fill state and program, and the eight weeks of signup counts. The Alerts page links to each understaffed shift, and its navigation badge shows the count for the signed-in account. Coordinators can dismiss an alert from the list.

I verified both sign-in flows, role scope, dismissal and retry, badge updates, alert reappearance after cancellation, and zero values for an account with no programs. Chrome checks covered desktop and mobile layouts. Lint, type checking, all 42 tests, and the production build passed.

## 52. Start Phase 9 with date-relative demo data

With `SEED_VOLUNTEER_PASSWORD` set alongside the two coordinator passwords, `npm run seed` creates two coordinators, twelve volunteers, three active programs, one archived program, and fourteen shifts. The shifts cover all four fill states, with two dismissed alerts, a note, a cancellation, and signup activity across several weeks. PostgreSQL places each shift at its intended local time in `ORG_TIMEZONE`.

A disposable PostgreSQL run verified both seed modes, both demo logins, role scope, timeline entries, the roster CSV, and dashboard data. Same-day reseeding preserved the entire snapshot and existing edits. A simulated next-day run added fresh slots and skipped a conflicting signup. Lint, type checking, all 42 tests, and the production build passed.

## 53. Review the blueprint failure cases and safeguards

The plan now maps all twelve recorded failure cases and the application safeguards to code and test evidence. A PostgreSQL regression verifies row-level security on all nine project tables and caller permissions on the `shift_status` view.

A disposable database reader with explicit read grants saw zero project rows. The production build still served scoped alerts and dashboards for the seeded accounts. The client asset check used synthetic server credentials. Lint, type checking, all 43 tests, and the production build passed.

## 54. Benchmark shift discovery and dashboard queries

I ran the application SQL against 5,000 shifts and 15,000 signups on disposable PostgreSQL 16.16. The filtered list used the active signup index for 100 matching shifts. The unfiltered list ran that count for 4,500 shifts, and signup history accounted for most of the coordinator dashboard time.

I compared the dashboard’s date filter with a direct join to the eight week buckets. The responses matched for both roles. The week join was slower, so I kept the existing SQL and recorded the measured medians and plan observations in the schema notes.

## 55. Complete Phase 9 with the error-message review

I reviewed the error catalogue, input validation, and form feedback. The messages now explain when to wait before closing a shift or signing in again, how to resolve signup and scheduling conflicts, and why a volunteer with an in-progress signup cannot be removed. The recurring schedule form receives reversed and oversized date-range errors on its end-date field. Shift searches explain the available sort choices and page-size limit.

The production HTTP checks verified the recurring date fields, filter feedback, minimum headcount, and closure message. The integration suite covered the membership and sign-in time boundaries. Lint, type checking, all 43 tests, and the production build passed on the locally seeded PostgreSQL setup.

## 56. Start Phase 10 with hosted release checks

The GitHub CI check passed on `b8262da`. Both Supabase poolers connected with TLS verification to PostgreSQL 17.12 in Mumbai (`ap-south-1`). The database has all six migrations, row-level security on all nine project tables, and `security_invoker` on the `shift_status` view.

The local production build returned HTTP 200 from `/api/health` using the hosted database and reported `commit: local`. The hosted database had none of the seeded demo accounts at the preflight check.

## 57. Verify the first Vercel deployment

Vercel marked the deployment of `b8262da` as Ready, and the public landing and sign-in pages loaded at `busyproject-neon.vercel.app`. On the first deployment, `/api/health` returned `INTERNAL_ERROR`, and Vercel's runtime logs reported a failed database health check. The project's Production environment listed no environment variables.

## 58. Verify the Vercel redeployment

The live `/api/health` endpoint returned `status: ok` and commit `b8262daa8192cb74432a4cf34d0a0ddc0fd9ebfa`, which matched the expected Git commit. The public landing page loaded and its Sign in link opened the sign-in form. A read-only Supabase query found none of the expected demo coordinator or volunteer accounts.

## 59. Seed Supabase and verify both live roles

The hosted seed created two coordinators, twelve volunteers, three active programs, one archived program, and fourteen shifts covering all four fill states. The database check found 22 memberships, 15 active signups, one cancelled signup, and two dismissed alerts. The demo passwords are stored in the ignored local environment file.

On Vercel, both demo roles signed in, received a secure session cookie, loaded their dashboard and alerts, and signed out. The coordinator saw three programs and four alerts. The volunteer saw two programs and three alerts. The health endpoint reported `status: ok` on `d2d9e7e`.

## 60. Walk through all ten goals on Vercel

All ten live checks passed on `d2d9e7e`. The walkthrough used both demo roles, the production API, and rendered pages for the programs, shift search, alerts, dashboard, and timeline. It covered signup and closure rules, the recurring schedule report and roster CSV, and the alert returning after a cancellation.

I archived the two test programs and removed their temporary memberships and upcoming signups. A read-only database check confirmed the original seed still has four programs, fourteen shifts, 22 memberships, 15 active signups, and two dismissed alerts. At the time of the walkthrough, the live health response indicated function execution in `iad1`.

## 61. Verify the Mumbai production redeploy

The production app redeployed `d2d9e7e` with its Vercel function region set to Mumbai (`bom1`), matching the Supabase region. The public `/api/health` endpoint returned HTTP 200 and `status: ok`. Both demo roles signed in, loaded their dashboards through functions executing in `bom1`, and signed out successfully.

## 62. Start the UI/UX pass with the shared header

The shared header now has a compact menu on narrow screens, a visible link with the scoped Alerts count, current-page and section indicators, and a keyboard skip link. On mobile the menu opens with focus on Dashboard and returns focus to its trigger when closed with Escape.

Playwright MCP verified signed-out, coordinator and volunteer headers at 320, 390, 768 and 1440 px. The header measured 65 px at 390 px compared with 155 px in the audit. The checks covered role-specific links, menu dismissal, skip-link focus, mobile sign-out and the badge updating after an alert dismissal. Lint, type checking, seven unit tests and the production build passed.

## 63. Standardise shift states and controls

Shift search, Program details, Shift details and Alerts now use the same labelled status chips. Shift search and Shift details also share button, field, focus and feedback styles. The styled actions measured at least 44 px high in the browser.

Playwright MCP verified both roles at 320, 390, 768 and 1440 px. It checked the four status treatments, keyboard focus, filter validation and reset, pagination, the disabled signup state, and the live status after signup and cancellation. A 183-character location fit the search and detail screens at 320 and 640 px. Lint, type checking, seven unit tests and the production build passed.

## 64. Make Program details easier to navigate

Coordinators can jump to Shifts, Schedule and Members from the top of Program details. Schedule links directly to the recurring form, and Members links to the add-volunteer form alongside the roster export. The section headings receive focus when a shortcut is used. Long program names now wrap within the page width.

Playwright MCP verified both roles at 320, 390, 768 and 1440 px. It checked keyboard jumps, Back and direct section links, an 87-character name, empty states, archived and out-of-scope views, and Edit and Delete dialog focus. In the disposable database, it created a one-off shift and a recurring shift, added a volunteer, and downloaded the updated CSV. Lint, type checking, seven unit tests and the production build passed.

## 65. Bring shift search results higher on the page

Keyword search stays visible, with program, status, date, sorting and page-size controls in a collapsible Filters section. Applied options appear below the section so they stay visible when it is closed. If validation fails, the feedback appears under the keyword field and the filter controls reopen.

Playwright MCP verified both roles at 320, 390, 768 and 1440 px. The first result was visible in the initial viewport at each width. The checks covered combined filters, the empty state, all three sort options, pagination, Back, out-of-range pages, date validation, reset, keyboard access and submitting filters with JavaScript disabled. Lint, type checking, seven unit tests and the production build passed.

## 66. Put the primary action first on Shift details

Volunteers see their signup status and applicable action together below the shift summary. Coordinators see volunteer assignment before the active roster, with closure in a separate section. The signup panel explains why a signup is unavailable, and a failed update shows its message alongside the relevant control. After a successful update, focus returns to the signup panel or coordinator roster.

Playwright MCP verified both roles at 320, 390, 768 and 1440 px. It checked all four shift states, signup and cancellation for both roles, archived signup guidance, early and eligible closure, timeline notes, access scope and long labels. The primary action was visible without scrolling at all four widths on the open shift. Lint, type checking, seven unit tests and the production build passed.

## 67. Make the Dashboard easier to scan across screen sizes

The Dashboard now puts Find shifts beside the reporting period and gives the four weekly totals more prominence. The eight-week chart shows horizontal bars on mobile and columns on wider screens. The fill-state breakdown uses the shared status chips. When there are no shifts by program, coordinators can go to Programs and volunteers can go to My Programs.

Playwright MCP compared the totals, weekly signups and both breakdowns with the Dashboard API for both roles at 320, 390, 768 and 1440 px. It also verified zero weeks, both empty-state links, keyboard navigation, a long program name and rendering with JavaScript disabled. Lint, type checking, seven unit tests and the production build passed.

## 68. Finish the Alerts, account and program-list screens

Alerts show the volunteers still needed, signup counts and local urgency. Dismissal updates the badge and returns focus to the list. The public home and account forms share the same controls and feedback styles. Program lists keep their role-specific destinations and explain how archived programs and volunteer memberships affect the list.

## 69. Complete the navigation, closure and archive fixes

Sign-in restores allowed app destinations and their search parameters. A native form submission uses the same authentication service, session cookie and request-origin check as the JSON login. Coordinator program status lives in the URL. Shift details can return to the filtered search that opened it. Closing a shift shows the eligible time and asks for confirmation. Archived programs keep their history and roster. The server and UI block new manual and recurring shifts until the program is restored.

## 70. Verify recovery and run the release checks

Dashboard, Alerts and My Programs have loading feedback. A route error can be retried, and missing or out-of-scope resources share a neutral recovery page. The favicon served locally and the Vitest configuration runs as ESM.

All 46 Vitest tests passed on disposable PostgreSQL 16.16, including regression tests for native login and both archived scheduling paths. Playwright MCP passed 16 end-to-end workflows and captured 57 route screenshots at 390, 768 and 1440 px. Additional checks covered 320 px, stale capacity and archive updates, a stale alert, a delayed database read and recovery from a controlled database error. The live Vercel health check reported the prior commit `f00c2ef`. [Verification evidence](assessment/implementation-verification.md)

## 71. Add role-specific sign-in and dashboard layouts

The landing page has separate coordinator and volunteer sign-in buttons. Each form uses the same account service, and the server checks the stored role before issuing a session for a selected entry point. The coordinator dashboard puts weekly reporting alongside a program management link and a short staffing alert list. The volunteer dashboard prioritises upcoming signups and suitable shifts in the volunteer’s active programs. Both views retain the weekly totals, the eight-week chart and the state and program breakdowns.

Playwright verified the two entry points, rejection of a mismatched role, native sign-in with a protected return path, and both layouts at 320, 390, 768 and 1440 px. A local signup moved a shift into My upcoming shifts, and cancellation returned it to the available list. The empty volunteer view, lint, type checking, all 48 tests on disposable PostgreSQL and the production build passed.

## 72. Extend the demo seed through the reviewer window

Both reviewer accounts signed in on Vercel. The coordinator saw three active programs, all four shift states, four alerts and a roster CSV. The volunteer saw two active programs, two upcoming signups and three alerts. The last upcoming live shift was on December 5.

The local seed now creates 20 shifts, with six additional slots through day 14. On a fresh disposable database, both roles had alerts on every simulated morning through day 14, and the volunteer had a confirmed signup and an available shift on each of those days. Rerunning the same day's seed preserved the row counts and a manual shift edit. Lint, type checking, 48 tests and the production build passed.

## 73. Bring staffing alerts and the next booked shift to the top

The coordinator dashboard shows up to three understaffed shifts above the weekly totals. The preview covers today through three days ahead and shows each shift’s program, schedule and remaining volunteers needed. Each row opens its shift, and View all alerts opens the full list.

The volunteer dashboard highlights the earliest confirmed shift in the header. Additional bookings appear below it alongside available shifts. A volunteer with no upcoming booking sees an empty state next to the Find shifts action.

Playwright checked both roles at 320, 390, 768 and 1440 px, including alert counts, shift links, empty states and weekly reports. Lint, type checking, the production build and all 48 tests passed on the local setup with disposable PostgreSQL.

## 74. Make coordinator scheduling and program creation easier to find

Coordinators can open the Create shift form from Dashboard or Shifts, choose an active program, and open the saved shift. Active program details also link directly to their scheduling form. Creating a program from the Archived tab returns to Active and shows the saved program immediately with a link to its detail.

The program tabs filter loaded data and keep their URL and browser history without a server request. Programs, Shifts and Create shift have loading states, and applying or clearing shift filters keeps navigation inside the app. Program and member reads perform their access or existence checks in the data query to reduce database round trips.

Playwright reproduced the original hidden-program behaviour and verified that the fix shows the new program during a delayed refresh. It also confirmed shift creation, the saved schedule, client-side filtering, volunteer access restrictions and the loading fallback on delayed Programs navigation. The sampled warm coordinator requests on the existing Vercel build took 76–234 ms. The reported 9–15-second delay was not reproduced. All 48 tests and the production build passed.

## 75. Link the dashboard totals and audit the assignment

Each weekly total opens the records behind it. The shifts and Open cards use the existing server-side date and state filters. Signup activity groups signups by shift using the signup date, and closures use the recorded close date. Both activity pages keep the dashboard's role scope.

Playwright verified all four counts and destinations for both roles, including keyboard activation and empty reports. Lint, type checking, the production build, and all 48 tests passed on the local setup with disposable PostgreSQL. The [README audit](assessment/readme-compliance.md) records the remaining submission gaps and the current roster export scope.

## 76. Complete the reviewer documents

The architecture now describes the browser, application and database responsibilities, the signup transaction, and the scope choices. The work plan records the build order and separates the 12-hour budget from untracked actual time. The submission includes the live and repository links, verified reviewer accounts, the stack and an honest goal checklist.

## 77. Retain former volunteers’ roster hours

The coordinator CSV includes current members and volunteers with qualifying signups in the program. It keeps one row per person, zero hours for members without signups, and historical hours after membership removal. Cancelled signups and deleted shifts are excluded.

The strengthened PostgreSQL tests reproduced the missing rows on the previous query and passed with the fix. All 48 tests passed. Playwright downloaded the archived-program roster and verified the recurring generator’s created, holiday and duplicate outcomes. Goal 7 is marked Done in the submission.

## 78. Make the roster download visible on program details

The live coordinator download worked from the Members section, below the schedule and shift list. The link now sits by the program name. Playwright checked visibility at 320, 390 and 1440 px, downloaded the roster from active and archived programs, and verified that volunteers cannot access the export.

## 79. Finish the AI prompt log

The prompt log records selected requests in chronological order. It includes the short build directions and follow-ups, the full scope of the browser audit, the choices made during UI and deployment work, and the corrections verified after testing. Technical outcomes link to the implementation, tests, or work log where they were recorded.

## 80. Add calendar downloads and a shift waitlist

Volunteers can download an `.ics` event for their own upcoming booking from Dashboard or Shift details. They can join a full shift's waitlist and claim an eligible opening from their dashboard. A claim uses the normal signup transaction, and coordinator assignment remains available.

All 51 tests passed with disposable PostgreSQL, including calendar access and time encoding, waitlist order, conflicts, member removal, stale claims and row-level security. Playwright downloaded the calendar file and verified the two-volunteer journey from joining the queue to cancellation, offer, claim, and leave. Lint, type checking and the production build passed.

## 81. Release the calendar and waitlist and finalise the submission docs

Hosted migration 0007 was applied before deploying the feature build. The runtime connection verified the waitlist table's row-level security and read the priority view. The synthetic fixtures were refreshed through December 17, including the filled Pantry packing team shift for the reviewer volunteer.

On Vercel commit `cafd643`, Playwright verified both demo sign-ins, the calendar and roster downloads, and the filled shift’s waitlist entry point. The final local production build, lint, type checking and 51 tests passed. The submission, five supporting docs, planning documents and assessment index were checked against the release.

## 82. Open shift details from anywhere in a search result

Each Shifts result is one link, so clicking the location, schedule, or status badge opens the same detail page. Playwright checked Open, Partially Filled, Filled and Closed badges for both roles. The return link kept the chosen filter, sort order and results page. The row also opened with Enter and fit at 320 px.

## Next checkpoint

Review the submission links and walkthrough before sending it.
