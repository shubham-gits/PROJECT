# Submission

Volunteer Scheduling is a web app for coordinating volunteer programs, shifts and signups, with separate coordinator and volunteer views.

## Links

- [Public GitHub repository](https://github.com/shubham-gits/PROJECT)
- [Live application](https://busyproject-neon.vercel.app)

## Notes for the reviewer

Choose the sign-in button for the role you want to review. Coordinators can create a shift from Dashboard or open Programs to try recurring scheduling and roster export. Volunteers can open My Programs or Find shifts to see their program scope and manage their own signups.

The demo uses Asia/Kolkata for schedules and reporting. Both demo accounts were verified on December 3, 2026 on deployed commit `3cbf152`. The latest upcoming demo shift in that check was December 5. Vercel and Supabase serve the live demo. [Deployment health](https://busyproject-neon.vercel.app/api/health)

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
| 7 | Recurring schedule and roster | Done | Recurring generation reports created shifts, holiday skips and duplicates. The CSV includes current members and former volunteers with qualifying signup hours, including hours on Closed shifts. Verified locally after the deployed revision above. |
| 8 | Dashboard | Done | Weekly shift, signup and closure totals, fill-state and program breakdowns, and eight weekly signup values. |
| 9 | Immutable history | Done | The timeline records actions and their actors. Database triggers protect rows from edit, deletion and truncation. |
| 10 | Understaffed alerts | Done | Role-scoped alerts and a navigation badge. A dismissed shift reappears when a cancellation takes it from Filled to understaffed within the alert window. |

[Detailed verification and remaining gaps](assessment/readme-compliance.md)

## How much time did you actually spend?

I did not log actual elapsed time. The work was split into six planned sessions with a 12-hour budget. The [work plan](docs/plan.md#working-budget) shows those allocations and the order in which I built the features.

## What would you do next, with another 12 hours?

First, refresh the hosted demo fixtures and run the reviewer walkthrough on the release commit. With the remaining time, test a narrower database role in a preview environment and measure the slowest hosted journeys before adding caching or pagination.

## What are you least happy with in this codebase, and why?

Broad shift search computes an exact match count on each request. That keeps pagination accurate, and the count gets more expensive as the number of matching shifts grows. I would profile this read path first with realistic hosted data.
