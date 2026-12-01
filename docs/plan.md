# Plan

## Build order so far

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

## Working budget

The assignment suggests about 12 hours in total. I did not track time during the completed checkpoints. The allocations below are planning figures I set after the initial setup. I will log actual time after each remaining session.

| Work | Budget allocation | Actual time |
| --- | ---: | --- |
| Blueprint review, scaffold and initial tooling | 2 h | Untracked |
| Finish Phase 0, verify connectivity and build the database foundation | 2 h | Untracked |
| Authentication, roles, programs, memberships and shift management | 2 h | Pending |
| Signup, cancellation, closure, timeline and real PostgreSQL rule tests | 2 h | Pending |
| Shift discovery, recurring schedules, CSV export, alerts and dashboard | 2.5 h | Pending |
| Seed data, deployment verification and submission | 1.5 h | Pending |
| **Total planned** | **12 h** | |

## Scope decisions

All ten required goals are still in scope. Stretch goals are deferred. If a session overruns, I will simplify presentation first and record any incomplete requirement in SUBMISSION.md.
