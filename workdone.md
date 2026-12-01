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

## Next checkpoint

Start Phase 5 with the signup transaction and its membership, capacity, and overlap rules.
