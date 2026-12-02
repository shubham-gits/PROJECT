# Architecture

Volunteer Scheduling serves one organisation. Coordinators manage programs, memberships, shifts and rosters. Volunteers see the programs they belong to and manage their own signups. Both roles use the same application and database.

## Moving pieces and where they run

| Piece | Where it runs | Responsibility |
| --- | --- | --- |
| Browser UI | The user's browser | React controls handle forms, dialogs and feedback. Navigation and server-rendered results use Next.js App Router. Client forms send same-origin requests for actions such as signup and shift creation. |
| Page rendering and HTTP API | Node.js on Vercel in Mumbai | Server Components load page data directly from the server modules. Route handlers expose JSON actions and the roster CSV. They validate write origins and use the same service layer as the pages. |
| Authentication and scheduling services | `src/server` in the same Next.js deployment | Bcrypt verifies passwords and a signed HttpOnly cookie carries the session user ID. The server loads the current account from PostgreSQL and checks the role and relevant membership. Domain services own capacity, lifecycle and archive rules. |
| PostgreSQL | Supabase in Mumbai | Stores accounts, programs, memberships, shifts, signups, events and alert dismissals. It enforces foreign keys, unique active slots, non-overlapping active signups and append-only history. The `shift_status` view derives fill state from active signups and closure. |
| Migrations and demo seed | A developer machine or disposable CI environment | The scripts apply numbered migrations and insert demo fixtures. The application connects through the transaction pooler using `DATABASE_URL`. Migrations and seeding use `DIRECT_URL`. All database URLs and the session signing key come from environment variables. |

Page data flows from the browser to the App Router, through a server module, and into PostgreSQL. A JSON action follows the same path through a route handler. After successful writes, the browser refreshes affected server-rendered data. Calendar filters, recurring shifts, alerts, and dashboard weeks use the organisation's configured time zone, `Asia/Kolkata` in the demo.

Role and membership checks run before scoped reads and inside services that mutate data. PostgreSQL protects invariants that must hold across simultaneous requests. Row-level security blocks direct access through unprivileged database API roles. The deployed server uses a privileged database connection, so isolation between application users depends on server-side checks. [Schema and integrity rules](schema.md) · [Deployment settings](plan.md#phase-10-deployment-settings)

## Signup request path

1. `POST /api/shifts/:shiftId/signups` checks the request origin, reads the signed session, and loads the account from PostgreSQL. The service validates the request and determines which volunteer the caller can sign up.
2. The service opens a Read Committed transaction and locks the shift row. It locks the relevant membership and program rows while checking membership, archive status and closure. It checks for an existing active signup and reads the active count from `shift_status` under the shift lock.
3. For an upcoming shift, the service checks waitlist priority for volunteer signups. If the request is eligible for a spot, the service inserts the signup. A database trigger copies the shift time window, and PostgreSQL checks it against the volunteer’s other active signups.
4. The service adds a `signup` event and records the old and new fill states when they differ. The API returns 201 after the transaction commits. A failure rolls back the signup and its timeline entries together.

The shift detail page reads the same server-side service as the detail API. Coordinators receive the active roster. Volunteers receive their own signup and the aggregate count after the service checks program membership. The page refreshes after a successful action so it displays the current derived state.

## Calendar export and waitlist

The calendar endpoint checks that the signed-in volunteer owns an active booking in an upcoming shift in an active program. It downloads one iCalendar event using the shift's stored UTC times, program name and location. [iCalendar specification](https://www.rfc-editor.org/rfc/rfc5545)

Waitlist joins and leaves serialize against the shift lock. The volunteer dashboard and shift details show offers using the same eligibility and capacity rules as the signup service. Claiming a spot rechecks the offer and creates a normal signup. The transaction removes the waitlist entry and records the normal signup history. Coordinators retain manual assignment.

The hosted rollout applied [migration 0007](../db/migrations/0007_shift_waitlist.sql) before Vercel deployed the code that queries the new table and view. The migration runner records the applied filename and skips recorded migrations on later runs.

## Scope decisions

- A single Next.js deployment keeps browser and API actions on the same origin and allows server-rendered pages and API handlers to share the scheduling services.
- The roster measures scheduled signup hours. Attendance tracking would require a check-in and reconciliation workflow, so it was deferred along with reminders and team signups.
- Sessions use signed cookies. Immediate cross-device revocation and a dedicated non-owner hosted database role were left for a separate hardening pass. The assignment prioritised the two-role workflow and the correctness of concurrent scheduling changes.
