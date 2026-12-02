# Schema

I built the database in numbered migrations. The migration runner applies them in order and records each filename and application time in `schema_migrations`.

## Tables

| Table | Columns and types |
| --- | --- |
| `users` | `id` UUID, `email` `citext`, `password_hash`, `name`, and `role` text, `created_at` `timestamptz`. |
| `programs` | `id` and `created_by` UUID, `name` and `description` text, `archived_at`, `created_at`, and `updated_at` `timestamptz`. |
| `program_members` | `program_id`, `user_id`, and `added_by` UUID, `created_at` `timestamptz`. The primary key is `(program_id, user_id)`. |
| `shifts` | `id`, `program_id`, `created_by`, and `closed_by` UUID, `location` text, `duration_minutes` and `required_headcount` integer, `starts_at`, `ends_at`, `closed_at`, `deleted_at`, `created_at`, and `updated_at` `timestamptz`. |
| `signups` | `id`, `shift_id`, `volunteer_id`, `created_by`, and `cancelled_by` UUID, `status` text, `during` `tstzrange`, `cancelled_at` and `created_at` `timestamptz`. |
| `shift_waitlist` | Identity `id` bigint, `shift_id` and `volunteer_id` UUID, and `created_at` `timestamptz`. A unique constraint permits one entry per shift and volunteer. |
| `shift_events` | `id`, `shift_id`, `actor_id`, `volunteer_id`, and `signup_id` UUID, `type`, `from_state`, `to_state`, and `note` text, `created_at` `timestamptz`. |
| `alert_dismissals` | `shift_id` UUID primary key, `dismissed_by` UUID, `dismissed_at` `timestamptz`. |
| `login_attempts` | `email` `citext` primary key, `window_started_at` `timestamptz`, `failures` integer. |
| `schema_migrations` | `filename` text primary key and `applied_at` `timestamptz`. |

A program has many shifts. A shift has many signups, waitlist entries and timeline events, and at most one alert dismissal. `program_members` joins users and programs many to many. Signups preserve which volunteer joined and who acted. Timeline events always have an actor and can reference a volunteer or signup. Signup and event foreign keys restrict parent deletion to preserve history. Waitlist entries cascade when their shift or user is physically deleted.

## Where rules are enforced

- I used database constraints for unique case-insensitive emails, valid roles and signup statuses, positive shift durations and headcounts, and matching shift end times.
- A partial unique index protects active shift slots. A separate partial unique index allows one active signup per volunteer and shift. A GiST exclusion constraint prevents that volunteer's active signups from overlapping across programs.
- Triggers protect the timeline from edits, deletions, and truncation. `state_changed` events carry both states. The other event types leave the state fields empty.
- Row-level security is enabled on every project table. The `shift_status` and `shift_waitlist_priority` views use the caller's permissions. Initial Supabase verification checked the database API roles against application tables. The release check confirmed the new queue table's row-level security and the priority view's caller-security setting.
- The application checks identity, role, membership, capacity, and shift lifecycle rules. Signup locks the shift and re-reads the active count inside the transaction. Lifecycle writes record history in the same transaction as each change.

Sign-in attempts are keyed by email and can exist before an account exists. PostgreSQL serializes attempts for the same address. The app resets the counter on successful sign-in or when a new 15-minute window starts.

## Copied and derived values

`signups.during` copies the shift window as `[start, end)` so PostgreSQL can compare ranges in the exclusion constraint. The half-open window allows back-to-back shifts. Triggers recalculate active signup windows when a shift moves and keep cancelled windows for history.

`shift_status` derives Open, Partially Filled, and Filled from each shift's active signup count. The view reports Closed from `closed_at` and hides soft-deleted shifts. Its indexed `LATERAL` count kept the program-filtered benchmark to 100 signup rows for 100 matching shifts.

`shift_waitlist_priority` ranks eligible volunteers by entry ID. It checks current membership and active signup overlaps. The application compares the rank with the number of openings on an upcoming shift. It evaluates that rule under the shift lock when a volunteer claims an offer.

## At 100× the data

I ran the SQL emitted by the application through `EXPLAIN (ANALYZE, BUFFERS)` on disposable PostgreSQL 16.16. The fixture had 50 programs, five of them archived, 5,000 shifts, 10,000 active signups, and 5,000 cancelled signups. Each time is the median of seven warm executions of the main query. The readings describe local database execution and exclude request handling and network time.

| Query | Median | Plan observation |
| --- | ---: | --- |
| Shift list for one program | 2.6 ms | The signup index was probed for each of the 100 matched shifts. |
| Shift list for a volunteer in three programs | 3.6 ms | The signup index was probed for 300 matched shifts. |
| All active programs, first page | 28.3 ms | The count and list visited 4,500 eligible shifts. |
| All active programs, page 220 | 29.0 ms | The offset still required counts for all 4,500 eligible shifts. |
| Coordinator dashboard | 38.0 ms | The signup history scanned 15,000 signup rows. The fill-state count ran for 315 shifts in the local week. |
| Volunteer dashboard | 10.6 ms | The history scanned the same signup table, and the local weekly fill-state count ran for 21 scoped shifts. |

The existing `LATERAL` count limits signup work to matching shifts. Broad discovery and the dashboard history are the first paths I would remeasure as data grows. For broad search the exact total requires reading all matches, and deep pages add offset work. For the dashboard, signup history was the largest part of the coordinator plan. I would revisit pagination and timestamp indexes after measuring at the next data size.
