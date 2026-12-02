# Submission

Volunteer Scheduling is a web app for coordinating volunteer programs, shifts and signups, with separate coordinator and volunteer views.

## Links

- [Public GitHub repository](https://github.com/shubham-gits/PROJECT)
- [Live application](https://busyproject-neon.vercel.app)

## Notes for the reviewer

Choose the sign-in button for the role you want to review. Coordinators can create a shift from Dashboard. Open **Programs → Riverside Food Pantry** for recurring scheduling and **Download roster CSV**. Volunteers can open **My Programs** or **Find shifts** to see their program scope and manage their own signups.

Both roles were verified on the December 3, 2026 release, `cafd643`. The reviewer volunteer had 17 upcoming shifts across their programs, with the sample schedule running through December 17 in Asia/Kolkata. [Deployment health](https://busyproject-neon.vercel.app/api/health)

### Calendar and waitlist

- Sign in as a volunteer and open **Dashboard → Next shift → Add to calendar** to download a calendar event for a confirmed booking.
- In **Find shifts**, search for **Pantry packing team**. The filled demo shift has a **Join waitlist** action. When a spot opens, the earliest eligible volunteer sees **Claim spot** on the dashboard.

Playwright verified both live demo accounts, the calendar and roster downloads, and the waitlist entry point. The two-volunteer queue, cancellation, and claim walkthrough ran against the local production build and disposable PostgreSQL. [Verification report](assessment/readme-compliance.md)

## Demo credentials

| Role | Email | Password |
|------|-------|----------|
| Coordinator | `coordinator1@example.com` | `pXse6HOuXFUBWGIgW5zAANEC4RP-EL2a` |
| Volunteer | `volunteer1@example.com` | `0KTsmUlsFKIwk5MyxTiamvhaC4omCe5V` |

## Stack

| Layer | What you used | Why |
|-------|---------------|-----|
| Frontend | Next.js App Router, React, Tailwind CSS and Radix UI | Server-rendered pages for scoped data, with client controls for forms and scheduling actions. |
| Backend | Next.js route handlers on Node.js, TypeScript and Zod | One deployment shares the same validation and scheduling services across pages and the HTTP API. |
| Database | Supabase PostgreSQL and Postgres.js | Transactions, row locks, indexes and constraints enforce capacity and prevent overlapping bookings. |
| Hosting | Vercel for the application, Supabase for the database | Both run in Mumbai, which keeps the app-to-database path in the same region. |

## Goal checklist

| # | Goal | Status | Notes |
|---|------|--------|-------|
| 1 | Accounts and roles | Done | Email and password sign-in for both roles. The server checks the current role and membership. |
| 2 | Programs | Done | Coordinators can create, edit, archive and restore programs. Archives retain their data. |
| 3 | Shifts | Done | Coordinators can create, edit and delete shifts within programs. Closed rosters are protected. |
| 4 | Shift lifecycle | Done | Fill state follows signup count. The server rejects overbooking, cross-program overlap and changes to the closed roster. |
| 5 | Membership | Done | Coordinators manage memberships. Volunteers can see their programs and sign up in their own scope. |
| 6 | Finding shifts | Done | Server-side text search, filters, sorting and pagination with an exact match count. |
| 7 | Recurring schedule and roster | Done | Recurring generation reports created shifts, holiday skips and duplicates. The CSV includes current members and former volunteers with qualifying signup hours, including hours on Closed shifts. |
| 8 | Dashboard | Done | Weekly shift, signup and closure totals, fill-state and program breakdowns, and eight weekly signup values. |
| 9 | Immutable history | Done | The timeline records actions and their actors. Database triggers protect rows from edit, deletion and truncation. |
| 10 | Understaffed alerts | Done | Role-scoped alerts and a navigation badge. A dismissed shift reappears when a cancellation takes it from Filled to understaffed within the alert window. |

[Detailed verification and submission checklist](assessment/readme-compliance.md)

## How much time did you actually spend?

I did not log actual elapsed time. The work was split into six planned sessions with a 12-hour budget. The [work plan](docs/plan.md#working-budget) shows those allocations and the order in which I built the features.

## What would you do next, with another 12 hours?

I would test a narrower database role in a preview environment and measure the slowest hosted journeys before adding caching or pagination. I would also measure how often waitlist offers go unclaimed before deciding whether time limits or reminders would improve coverage.

## What are you least happy with in this codebase, and why?

Broad shift search computes an exact match count on each request. That keeps pagination accurate, and the count gets more expensive as the number of matching shifts grows. I would profile this read path first with realistic hosted data.
