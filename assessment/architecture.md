# Application architecture and current journeys

Baseline commit [f00c2ef](https://github.com/shubham-gits/PROJECT/commit/f00c2efd998df1c07b0b2eb138fed9aeb0bb5ae4), verified on Vercel and built locally from the same checkout. The assignment defines ten capabilities for coordinators and volunteers in one organisation.

The [release architecture](../docs/architecture.md) describes the current implementation, including calendar downloads and the waitlist.

## System map

~~~mermaid
flowchart LR
    UI["Browser<br/>Next.js pages and interactive React controls"]
    SSR["App Router server pages<br/>Read identity and view data"]
    API["Next.js route handlers<br/>Validate input and enforce role and origin"]
    DOMAIN["Server modules<br/>Programs, scheduling, signup, alerts, dashboard"]
    DB[("Supabase PostgreSQL<br/>Constraints, transactions, shift status, history")]
    SEED["Local migration and seed scripts"]
    UI -->|"Navigate and render"| SSR
    UI -->|"Submit JSON or download CSV"| API
    SSR --> DOMAIN
    API --> DOMAIN
    DOMAIN -->|"Postgres.js through transaction pooler"| DB
    SEED -->|"Direct or session-mode pooler"| DB
~~~

One Next.js deployment serves both the UI and backend on Vercel. Its functions and the hosted database run in Mumbai. Server Components fetch identity and page data through services directly. Client Components manage dialog state, form state and feedback. They call same-origin route handlers for mutations and refresh server-rendered data after success. Shift discovery is a server-rendered GET form with shareable URL parameters. The app uses PostgreSQL as its system of record. No browser Supabase SDK, separate application API host, or third-party auth integration is used.

| Location | Responsibility |
| --- | --- |
| [src/app](../src/app) | Ten authored pages, shared layouts, and 22 JSON, CSV or health route handlers. Route groups share layout without affecting URLs. |
| [src/components](../src/components) | Shared header, role-aware navigation, alert badge, sign-in and registration fields, and sign-out. |
| [src/lib](../src/lib) | Role destinations, fill-state labels, and utility classes. |
| [src/server](../src/server) | Database client, clock, Zod validation, error mapping and domain modules. Transaction boundaries are in the scheduling, signup and membership services. |
| [db/migrations](../db/migrations) | Six PostgreSQL migrations with tables, indexes, triggers and views. |
| [scripts](../scripts) | Apply and record migrations, seed coordinators, and optionally seed date-relative demo fixtures. |
| [tests](../tests) and [GitHub Actions](../.github/workflows/ci.yml) | Unit and PostgreSQL regression coverage. CI installs dependencies, lints, checks types and runs Vitest against PostgreSQL 16. |
| [Project brief](../README.md), [build blueprint](../Volunteer%20Scheduling%20%E2%80%94%20Build%20Blueprint.md), [work plan](../Volunteer%20Scheduling%20%E2%80%94%20Work%20Plan.md) and [docs](../docs) | Requirements, release checkpoints, technical decisions and schema evidence. |

Locked versions include Next.js 16.4.6, React 19.3.1, Tailwind CSS 4.3.5, Radix UI 1.8.1, Lucide React 1.84.0, Postgres.js 3.4.10, Zod 4.6.7, jose 6.2.18, bcryptjs 3.0.3 and Vitest 5.1.2. The CSS has shadcn tokens and animation imports. The visible screens mostly use Tailwind utilities and native controls, with Radix dialogs and alert dialogs. The weekly chart uses CSS and semantic HTML.

## Request paths

1. A member opens a shift page. The page reads the signed session, loads the account and asks the shift service for role-scoped details, the roster and events.
2. The volunteer signs up through the shift action. The client posts to the same-origin handler. The handler reads the session, checks the request origin, validates the body and calls the signup service.
3. The service locks the shift and membership rows in a transaction. It checks archive and closure status, duplicate signup and capacity. PostgreSQL protects active signup windows with a GiST exclusion constraint.
4. The signup and history events commit together. The route returns a typed result or a domain error. The client refreshes the shift details and header alert count.

The dashboard and alerts pages use the same services as their API handlers. Accessible data is scoped before aggregates are rendered. The alert list and navigation badge share the same eligibility query. The seed and server both use Asia/Kolkata for the release, including weekly totals, calendar-date filters and recurring shifts.

## API inventory

All routes below are relative to the application. Authenticated reads use the current database role. The HTTP helper checks same origin on mutations and maps validation and domain failures to status codes and messages.

| Routes | Methods and audience | Purpose |
| --- | --- | --- |
| `/api/health` | GET, public | PostgreSQL connectivity and deployed Git SHA. |
| `/api/auth/register`, `/api/auth/login`, `/api/auth/logout` | POST, account flow | Create a volunteer, verify credentials and issue cookie, clear cookie. |
| `/api/me` | GET, signed in | Current account and role. |
| `/api/programs` | GET signed in, POST coordinator | Scoped list with explicit archived filter, program creation. |
| `/api/programs/:programId` | PATCH, coordinator | Update name and description. The program detail page reads its data directly on the server. |
| `/api/programs/:programId/archive`, `/restore` | POST, coordinator | Change archive status while retaining data. |
| `/api/programs/:programId/members` | GET, POST, DELETE, coordinator | View, add by email, and remove members subject to active signup rules. |
| `/api/programs/:programId/shifts` | POST, coordinator | Create a shift on the program. |
| `/api/programs/:programId/schedule/generate` | POST, coordinator | Create weekly occurrences and report each creation or skip. |
| `/api/programs/:programId/roster.csv` | GET, coordinator | Attachment with current members and active signup hours, including Closed shifts. |
| `/api/shifts` | GET, signed in | Server-side search, program/state/date filters, three sorts, exact total and paging. |
| `/api/shifts/:shiftId` | GET signed in and scoped, PATCH and DELETE coordinator | Details, role-scoped signup data and timeline, edit and soft delete. |
| `/api/shifts/:shiftId/signups` | POST, signed in | Self-signup or coordinator signup for a member. |
| `/api/signups/:signupId` | DELETE, signed in | Cancel the caller’s signup or a coordinator-managed signup. |
| `/api/shifts/:shiftId/close`, `/notes` | POST, coordinator | Close after shift ends or append a note. |
| `/api/dashboard`, `/api/alerts` | GET, signed in | Weekly aggregates and role-scoped understaffed shifts. |
| `/api/alerts/:shiftId/dismiss` | POST, coordinator | Dismiss an eligible shift for both roles. |

## Data model and safeguards

| Table or view | Role in the system |
| --- | --- |
| `users` | Case-insensitive unique email, bcrypt cost-12 hash, display name and role. |
| `programs` | Program name, description, creator and archive timestamp. One program has many shifts. |
| `program_members` | Composite-key join between program and volunteer. Scope flows from this relation. |
| `shifts` | Schedule, location, headcount, closure and soft-deletion timestamps. A partial index protects active slots. |
| `signups` | Shift, volunteer, actors, timestamps and active/cancelled status. One active signup per shift/volunteer. Stored half-open time range supports overlap prevention across programs. |
| `shift_events` | Append-only creation, edit, signup, cancellation, state-change, closure and note history. Database triggers guard updates, deletes and truncation. |
| `alert_dismissals` | One global dismissal per eligible shift. The relevant shift transitions can clear it. |
| `login_attempts` | Per-email attempts in a 15-minute window, with a five-failure limit and reset after successful sign-in. |
| `schema_migrations` | Applied migration filenames and timestamps. |
| `shift_status` | Security-invoker view deriving Open, Partially Filled, Filled and Closed while excluding soft-deleted rows. |

Email registration creates only volunteers. Coordinator accounts are seeded. The HS256 cookie contains the user ID and expiration. It is HttpOnly, Secure, SameSite=Lax and scoped to the host. The app reads roles from PostgreSQL for authenticated requests. Signup, membership, roster and dashboard scopes come from the account and query predicates. The project tables have row-level security and zero policies. The actual hosted service connection owns all nine tables and its login role bypasses RLS, which makes server checks the active application boundary. Read-only catalog inspection confirmed these properties in PostgreSQL 16.16 locally and 17.12 on Supabase. Full schema details and previous query benchmarks are in the [existing schema notes](../docs/schema.md).

## Current role journeys

| Role | Journey | Expected boundaries |
| --- | --- | --- |
| Signed out | Landing → Sign in or Register → account created → Sign in → Dashboard | Protected pages redirect to Sign in. The destination of a protected deep link is lost. |
| Coordinator | Dashboard → Programs → create/edit/archive or open program → manage shifts and volunteers → shift detail → assign, cancel, close, or add note | Archive excludes the program from defaults and alerts. Closure locks the roster. |
| Coordinator | Program detail → New shift or Recurring schedule → confirm result → open a created shift → Members → download roster | Recurrence reports holiday and duplicate slots and links created shifts. |
| Coordinator | Dashboard → Alerts → shift detail, or dismiss → updated badge | Dismissal applies to both roles. A Filled shift that drops below capacity can return to alerts. |
| Volunteer | Register or Sign in → Dashboard → My Programs → program shifts, or Shifts → search and filter → shift detail → self-signup/cancel → timeline | The volunteer must be a program member. The signup panel exposes their own signup. Out-of-scope IDs yield 404. |
| Volunteer | Dashboard or navigation badge → Alerts → shift detail | The list is membership-scoped and dismissal controls are coordinator-only. |
| Both | Sign out → Sign in | Navigation returns to the signed-out state. |

The assignment’s ten capabilities define the scope. Reminders, a waitlist, email recovery, and other stretch functionality are outside this baseline.
