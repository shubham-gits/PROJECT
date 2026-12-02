# Decisions

Log the decisions that actually shaped this codebase — the ones where a real alternative existed and
you picked one. At least five entries. For each: what you chose, what you rejected, and why. At least
one entry must be a decision you later reversed — say what changed your mind. It can be any entry
below, not necessarily the last one; add a **Later reversed:** line to whichever one it is.

## Decision 1 · Use PostgreSQL for scheduling integrity tests

I chose to run the scheduling integrity tests with Vitest against a disposable PostgreSQL database. I considered SQLite and database mocks because they would make local setup faster.

Preventing overbooking depends on PostgreSQL row locks and transaction behavior. Preventing overlapping signups depends on a PostgreSQL exclusion constraint. The integration tests need real migrations and separate connections to verify both behaviors. That adds a database setup step locally and in CI.

CI is configured to run the auth integration tests against PostgreSQL. I ran the same suite locally with a disposable test database. The scheduling lifecycle tests are planned for Phase 5.

## Decision 2 · Bundle Supabase’s public root CA

I first tried Node’s default certificate store. It could not verify the certificate chain for either pooler. I supplied Supabase’s published root CA and confirmed that both poolers passed a read-only connection check with certificate verification enabled.

I bundled the public CA with the shared database client so the app can verify Supabase’s certificates consistently across environments. I’ll need to refresh the bundled certificate when Supabase rotates its root CA.

## Decision 3 · Enforce signup overlap in PostgreSQL

I considered checking overlaps in the signup service. Two concurrent requests could both pass that check before either writes. I used a PostgreSQL exclusion constraint to enforce the rule across programs. This requires storing a copy of the shift window on each signup and keeping active windows in sync with database triggers. I verified on PostgreSQL 16 that two concurrent overlapping signup attempts produced one active signup and one `23P01` error.

## Decision 4 · Enforce the append-only timeline in PostgreSQL

I considered enforcing timeline immutability in the API. Direct SQL writes from maintenance scripts could bypass that protection. I added PostgreSQL triggers that reject `UPDATE`, `DELETE`, and `TRUNCATE` on `shift_events` while allowing new events to be inserted. I verified all four operations on PostgreSQL 16. This also means the integration tests will recreate the schema when they need to clear timeline data.

## Decision 5 · Derive shift fill state from active signups

I considered storing the fill state on each shift. That would make reads cheaper, but each signup, cancellation, and headcount change would also have to keep the stored state in sync. I used the `shift_status` view so the state always follows the current active signup count, required headcount, and closure status. The tradeoff is a count at query time. I verified all four states on PostgreSQL 16.

**Later reversed.** I first grouped all active signups for the `shift_status` view. On a fixture with 5,000 shifts, the program-filtered query scanned all 5,002 active signup rows. I switched to a `LATERAL` count keyed by shift. It read 100 signup rows through `signups_active_shift_idx` and returned the same 100 shifts. Fill state is still derived.

## Phase 1 database checks

| Blueprint §16 check | What I verified |
| --- | --- |
| 1. Extensions and overlap constraint | I applied all five migrations on Supabase PostgreSQL 17.12 and verified `btree_gist`, `citext`, and `no_overlap` in the catalog. |
| 2. Concurrent overlapping signup | Two local PostgreSQL 16.16 sessions raced across programs. One succeeded and one got `23P01`. |
| 3. Duplicate active signup | The duplicate returned `23P01` in the local check. I will verify the app's `ALREADY_SIGNED_UP` pre-check when the signup service is implemented in Phase 5. |
| 4. Five-way signup capacity | The SQL transaction pattern yielded one signup and four full results on five hosted transaction-pooler connections. The final active count was one. I will repeat this through the signup service in Phase 5. |
| 5. Append-only timeline | Local PostgreSQL rejected `UPDATE`, `DELETE`, and `TRUNCATE` and accepted new events. |
| 6. Filtered list plan | `EXPLAIN ANALYZE` showed an index-only scan of 100 signup rows after the `LATERAL` rewrite. I reapplied the migrations to a fresh local database and verified the four shift states, active-only counting, and soft deletion. |
| 7. Shift end time | PostgreSQL accepted `shifts_end_matches_duration` and rejected a mismatched end time with `23514`. |
| 8. Row-level security | I verified RLS on all eight hosted project tables. The pooled app role could read and write. Supabase's `anon` and `authenticated` roles could neither read project rows through the tables or view nor insert data. I removed the synthetic rows and checked that they were gone. |

## Decision 6 · Assign the volunteer role in registration

I gave self-registration one account type, volunteer. A role field would require a separate approval flow for coordinator access. The service validates the request and sets the role in the database insert. I will create coordinator accounts through the seed script.

## Decision 7 · Load the current role for each signed session

I considered storing the role in the session cookie to save a lookup. With that approach, a demotion could take until the cookie expired to take effect. The seven-day session holds the user ID and expiration. Each authenticated request reads the current account and role from PostgreSQL. I verified with the same cookie that coordinator access changes as soon as the database role changes.

## Decision 8 · Store sign-in limits in PostgreSQL

A process-local counter would give each serverless instance its own limit. I store failed attempts by case-insensitive email in PostgreSQL and hold the counter row locked during verification. Five failures in 15 minutes trigger a 429 on the next attempt. A successful login clears the counter. I verified the limit across email case variants and at the window boundary.

## Decision 9 · Keep the archive status on the program

I considered a boolean archive flag. I used `archived_at` so the same field records the current status and when the program was archived. The default list hides archived programs. An explicit filter includes them within the caller's existing access. Restoring clears the timestamp on the same program row, so its shifts and memberships stay attached. I verified that repeating archive or restore preserves the existing timestamps.

## Decision 10 · Resolve active commitments before removing a member

I considered cancelling a volunteer’s outstanding signups as part of removal. That would make a roster change cancel commitments without a separate coordinator action. I require coordinators to cancel active signups first while their shifts are still to come or in progress. I use the shift’s end time as the boundary and preserve signup history when removing the membership.

Removal locks the membership and then checks for active signups in that program. The Phase 5 signup transaction will take a key-share lock on the same row before inserting a signup. I verified with two PostgreSQL connections that removal waits for that lock and sees the newly committed signup.

## Decision 11 · Use the organization’s time zone for shift entry

Coordinators enter a calendar date and start time. A browser or server in another zone could interpret those inputs differently. The create service resolves them in `ORG_TIMEZONE` on PostgreSQL and adds the duration in elapsed minutes. The program page displays the schedule in the same zone. The HTTP check used a 01:15 start in Asia/Kolkata and verified that it stored as 19:45 UTC on the previous date.

The alert window covers today through three calendar days ahead in `ORG_TIMEZONE`, and the shift must still be in progress or upcoming. An edit from Filled to Partially Filled clears a previous dismissal inside that window. A test verified the reset late on local day three and kept the dismissal on day four.

## Decision 12 · Reuse the database overlap constraint for shift edits

A separate conflict query in the edit service could miss a signup committed between the query and the update. The edit locks the shift before counting active signups. When the time changes, the existing trigger updates the active signup windows and PostgreSQL checks them against the exclusion constraint. If a window overlaps another signup for the same volunteer, the shift change, signup windows, and timeline writes roll back together.

## Decision 13 · Soft-delete shifts and cancel active signups together

Setting `deleted_at` keeps the shift and its history. The same transaction cancels each active signup and records a cancellation event with the coordinator, volunteer, and signup. This frees the volunteer's time for another shift and keeps earlier cancellations intact. A retry finds the shift already deleted and returns 404 without creating more events.

A Closed shift with active signups can’t be deleted because that would cancel completed commitments. An empty Closed shift can be deleted. A test forced the cancellation event write to fail and verified that both the shift and its active signup were restored by the rollback.

## Decision 14 · Lock the shift before checking signup capacity

Two requests can see the same remaining spot before either inserts a signup. The service locks the shift first and then reads the active count from `shift_status` in a separate statement. The shift's other management operations use the same lock. In the five-connection test, all requests waited for the lock and only one got the final spot.

I check for a duplicate before checking capacity so a volunteer who already has a spot gets `ALREADY_SIGNED_UP` even when the shift is full. The database remains responsible for rejecting overlapping active signup windows across programs.

## Decision 15 · Close a shift without rewriting its roster

Closure records the coordinator and time and leaves the active signup records available for roster hours. The service allows closure at the scheduled end time and holds the same shift lock as signup and cancellation. That makes the outcome depend on which transaction acquires the lock first.

Cancellation updates only an active signup owned by the caller or managed by a coordinator. A repeat returns `ALREADY_CANCELLED` and adds no events. Cancellation and shift editing share the same local-day alert rule so both clear a dismissal only when a Filled shift becomes understaffed inside that window.

## Decision 16 · Use offset pagination for shift discovery

Offset pagination supports numbered pages. PostgreSQL applies the search and filters before counting matches, then returns the requested page. A shift ID breaks sort ties. An out-of-range page runs a count with the same filters because there is no result row to carry the window total. Deep pages still cost more as the offset grows.

Date filters include the selected calendar dates in `ORG_TIMEZONE`. Date sorting is chronological, and start-time sorting compares the local clock time across dates. Archived programs stay out of general results. An explicit program filter can include an archived program when the caller has access.

The Shifts screen keeps its applied filters in the URL. Applying filters starts at page one, and page links carry the current filters forward. Each page uses the shared server query and receives only the requested results.

## Decision 17 · Store coordinator notes as timeline events

Each note uses the existing append-only event table, so PostgreSQL applies the same immutability rule and keeps the author and timestamp. Coordinators can add a note after closure to record what happened once the roster is locked. Shift detail access also governs timeline access, and the page renders notes as plain text.

## Decision 18 · Generate weekly shifts from local calendar dates

A run covers up to 366 calendar days. PostgreSQL combines each matching date with the requested local start time, so a weekly shift keeps the same wall-clock time as its UTC offset changes. A nonexistent local start fails validation before any shifts are written. A holiday on that date is skipped as requested.

The generator shares the same insert and creation-event logic as a one-off shift. The existing unique slot index keeps repeats from overwriting shifts, and the generator reports those conflicts as skipped dates.

## Decision 19 · Format roster hours and protect spreadsheet cells

The roster sums active signup minutes for current members, including minutes on Closed shifts. It rounds each volunteer’s total to two decimal places after dividing by 60. Archived programs remain available for export to coordinators.

Text cells are quoted, and embedded quotes are doubled. A cell that starts with `=`, `+`, `-`, or `@` after leading whitespace gets an apostrophe before the original text. A legitimate name starting with a plus or minus therefore has an extra apostrophe in the raw CSV.

**Later revised.** Current membership and qualifying signups now both contribute volunteer IDs to the roster. The union gives each volunteer one row and preserves signup hours after membership removal. Current members with no qualifying signups still show zero hours. The hours continue to reflect active signups for shifts that have no deletion record.

## Decision 20 · Share the alert window between reads and resets

PostgreSQL compares each shift’s local start date with the reference date in `ORG_TIMEZONE`. The date difference must be zero through three days, and the shift’s end time must be later than the reference time. The list and the existing dismissal reset use the same predicate.

The list uses the derived fill state and hides dismissed shifts globally. It excludes archived programs and checks volunteer membership in the same query as the matching shifts.

## Decision 21 · Serialize global dismissal with shift changes

Dismissal takes the same shift lock as signup, cancellation, and editing before checking current eligibility. One row records the first coordinator and dismissal time. A repeat returns `204` and preserves that record. An existing shift outside the current eligibility rules also returns `204` with zero inserted rows.

The badge count and list share the eligibility query. Both reflect a global dismissal and the reset after a Filled shift loses a signup in the alert window.

## Decision 22 · Use local weeks and one scope for dashboard metrics

The dashboard uses Monday through Sunday in `ORG_TIMEZONE`. Scheduled start dates drive the shift totals and breakdowns, and Open means zero active signups. The closure total uses `closed_at`, so it can include shifts scheduled before this week. Signup totals use `created_at` and include previously cancelled signups on visible shifts.

The default scope uses active programs and shifts without a deletion record. Coordinators see all programs in that scope, and volunteers see the ones they belong to. One SQL statement applies this scope to all the aggregates so the response reflects a single database snapshot.

## Decision 23 · Make the Dashboard the signed-in landing view

Both roles go to the Dashboard after sign-in so the weekly figures are the first view they see. The navigation links to Programs for coordinators and My Programs for volunteers. The dashboard charts use CSS bars alongside visible counts and date labels.

The navigation renders the alert count on the server. Dismissal uses the same refresh as the shift signup controls, so the current page and its header update together after the mutation.

## Decision 24 · Add fresh demo slots while preserving prior runs

Demo programs have stable IDs. Each shift ID includes its program, local date, and start time. A same-day rerun keeps the existing slots, including edited or deleted shifts. Running the seed on a later local date adds fresh slots and preserves the earlier timeline. Setup adds memberships when a demo program is created, and new sample signups use the current membership and overlap constraints.

A password supplied through `SEED_VOLUNTEER_PASSWORD` enables the full demo dataset. The seed creates missing accounts and preserves existing password hashes. The rest of the data is written in the same transaction, so a failure rolls back the batch.

The reviewer schedule adds six slots through day 14. These leave confirmed work, available spots, and shifts entering the three-day alert window as the original slots pass.

## Decision 25 · Keep the dashboard signup date filter

I compared the existing local date filter with a query that joins signup rows directly to the eight calendar weeks. Both produced identical responses for coordinators and volunteers. Alternating the two queries on the same 5,000-shift fixture gave medians of 38.0 and 41.7 ms for coordinators, and 10.6 and 31.0 ms for volunteers. I kept the date filter because it was faster in both comparisons. The [benchmark notes](schema.md) record where the current query spends its work.

## Decision 26 · Keep alerts visible in a compact mobile header

The shared header measured 155 px at 390 px wide during the audit. The desktop header keeps the primary links visible. On narrow screens, the alert link and count stay in the header and the other signed-in destinations move into a keyboard-accessible menu. Those destinations take one extra action to reach, while the most time-sensitive entry remains visible.

The server still loads the account and scoped alert count. The navigation client receives the display name, role and count, and handles the menu, current-page state and keyboard focus. The compact header measured 65 px at 390 px for both roles.

## Decision 27 · Use in-page links for program tools

On narrow screens, coordinators had to pass the shift list and scheduling forms to reach the roster. Program details now has direct links to Shifts, Schedule and Members, with shortcuts to the recurring form and the add-volunteer form. The links give each destination an addressable fragment and work with the browser's Back button and keyboard focus.

Keeping the sections together means coordinators can move between the schedule, member list and forms without losing their place or form values. The page continues to render all applicable sections together, so very long shift and member lists still affect render cost.

## Decision 28 · Keep secondary shift filters in a native disclosure

Keyword search stays visible and secondary filters start collapsed at every width. Changing those filters takes an extra action, while the results move higher on the page. The applied-filter summary uses the same URL values that drive the server query. When that query fails validation, the controls reopen with feedback near the top of the form.

## Decision 29 · Separate shift signup from closure

Volunteers use a single panel for their own signup. Coordinators see a separate active roster because cancellation applies to a specific volunteer. Closure has its own section below these controls so its effect on the whole roster is clear. The exact close time and confirmation are planned for the closure behavior checkpoint.

## Decision 30 · Use one dashboard with a responsive signup chart

The Stitch dashboard sketches informed the emphasis on weekly totals, the link to find shifts, and the placement of the chart next to the fill-state breakdown on desktop. One dashboard serves both roles using their existing program access. The same eight dated values render as horizontal bars on narrow screens and columns on wider screens, so dates and zero counts stay visible in both layouts.

## Decision 31 · Return to the requested page after sign-in

Sign-in accepts a destination from a fixed list of application pages and from program or shift detail paths with a valid ID shape. The destination keeps the view's query parameters, and the destination page checks the user's role and membership on arrival. The login endpoint accepts both JSON and the browser's native form encoding through the same authentication service. Native failures redirect back with a public error code. Credentials stay in the POST body.

## Decision 32 · Pause new scheduling during archive

An archived program keeps its shifts, history, memberships and roster export. Coordinators can still manage an existing shift under the usual lifecycle rules. A shared program row lock orders manual and recurring scheduling against archive and restore. Both scheduling paths reject archived programs in the transaction. Restore opens those paths again.

## Decision 33 · Confirm closure once the shift has ended

The detail page shows the earliest close time in the organisation time zone. An open tab can enable the control when that time elapses. The coordinator confirms closure, and the server checks the current end time inside the transaction before locking the roster.

## Decision 34 · Keep infrastructure changes separate from the UI release

A disposable database verified that explicit grants and runtime-only row policies support normal application operations without schema ownership or RLS bypass. A hosted rollout needs its own migration and permission review. Signed sessions still expire after seven days and sign-out removes the current browser cookie. The proposed 30-day login-attempt retention period leaves the 15-minute failure window intact. A scheduled cleanup and per-session revocation would require separate implementation and verification.

## Decision 35 · Give each role its own sign-in and dashboard view

The two Stitch references prioritise different work. The coordinator dashboard shows coverage, program management and staffing alerts. The volunteer dashboard starts with personal signups and available shifts, followed by the required weekly reports. The two entry forms share authentication and session cookies. A form’s selected role acts as an expectation that the server checks against the account record. The stored role determines what the dashboard and protected pages can show.

The volunteer lists show the first three upcoming signups and the first three available shifts in active programs where the volunteer is a member. Availability excludes overlapping active signups. Each card links to the shift detail, where the server rechecks signup eligibility when the volunteer acts.

## Decision 36 · Put actionable shifts ahead of weekly reports

The coordinator preview sits above the totals and uses the Alerts page’s existing date window, ordering and dismissal rules. It shows up to three understaffed shifts and links to the full list. The volunteer header features the earliest active booking. The remaining bookings appear below, so each shift appears once in the dashboard’s upcoming schedule.

## Decision 37 · Reuse the shift form and update program tabs locally

The dashboard and Shifts page link to the coordinator scheduling form. It reuses the existing form and program-scoped create endpoint, so the same scheduling and archive rules apply. Program creation uses the saved response to show the program in Active before the background refresh. Active and Archived share the loaded program list and keep the selected tab in the URL.

## Decision 38 · Link each dashboard total to its matching records

The scheduled and Open totals reuse shift discovery with the reporting week's date filters. Signup activity uses the date the signup was made and groups counts by shift. Closure activity uses the date the coordinator closed the shift. The activity pages use the dashboard's role scope, so they explain the counts without showing other volunteers’ personal details.

## Decision 39 · Download a calendar event from a confirmed booking

Volunteers can download an iCalendar event from the next-shift card or their shift details. A file download works with calendar apps that import the standard format and avoids a third-party account connection. The calendar entry is a snapshot of the schedule at download time. The endpoint reads the current booking before exporting the file. [iCalendar specification](https://www.rfc-editor.org/rfc/rfc5545)

## Decision 40 · Give available spots to eligible waitlisted volunteers first

Volunteers opt into the queue on an upcoming full shift. Vacancies give the earliest eligible volunteers priority. Eligibility skips entries without current membership or with an overlapping active booking. A volunteer confirms an offer through the existing signup transaction, which rechecks the queue and capacity under the shift lock. Only a successful claim creates a signup. Coordinators retain manual assignment.

Offers appear in the volunteer dashboard and shift details, and are recalculated when those views load. A spot can move to the next eligible volunteer when the first leaves, becomes ineligible, or books an overlapping shift. Archiving pauses offers, and removing membership clears the volunteer's affected entries.

## Decision 41 · Run the additive migration before the application rollout

The previous deployment can continue using the existing signup tables after the waitlist table and view are added. I applied migration 0007 first and verified the runtime connection could read the view before pushing the application revision. The demo refresh uses stable seed IDs to preserve existing fixture rows on reruns.
