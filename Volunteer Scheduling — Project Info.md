# Volunteer Scheduling — Project Info

Nov 29, 2026 · @Rajeev

Volunteer Scheduling is a web application where coordinators set up volunteer programs and their shifts, volunteers claim the shifts they can work, and the number of spots still needed is always a live count. It is BUSY Infotech take-home Assignment 18, and this document says what is being built and what counts as finished.

The [submission](SUBMISSION.md) contains the deployed app, reviewer accounts, and final goal checklist.

## The problem

A community organization runs several ongoing volunteer programs, such as a food pantry, a weekend trail cleanup and a tutoring drive. Today shifts are organised over a group chat and a shared spreadsheet, which causes three failures:

- Two volunteers claim the same shift and nobody notices until both turn up.
- A volunteer committed to a shift in one program signs up for an overlapping shift in another, and one of the two goes unstaffed.
- A shift is one person short with two days to go, and the only way to see that is to count chat replies by hand.

One system replaces the chat and the sheet. Anyone can see which shifts are short-staffed with days to go, without counting replies.

## Who uses it

| Role | Can do | Cannot do |
| --- | --- | --- |
| Coordinator | Create, edit, archive and restore programs; create, edit and delete shifts; add or remove volunteers from a program; sign up or cancel any volunteer for any shift; close shifts after their time; add notes; dismiss alerts; generate recurring schedules; export the roster | Nothing is withheld; coordinators see everything |
| Volunteer | See the programs they belong to and the shifts in them; sign themselves up for a shift in those programs; cancel their own signups | Create programs or shifts, add anyone to a program, act on another volunteer's signup, or see programs they do not belong to |

The difference between the roles is enforced on the server, not just hidden in the interface.

## Key terms

| Term | Meaning |
| --- | --- |
| Program | An ongoing volunteer effort with a name and a description. It can be archived and restored. |
| Shift | One slot inside exactly one program, with a date, start time, duration, location and required headcount. |
| Required headcount | The number of volunteer signups a shift needs. |
| Signup | One volunteer committed to one shift, created by the volunteer or by a coordinator on their behalf. |
| Membership | A volunteer's link to a program. A volunteer can belong to many programs, and a program can have many volunteers. |
| Fill state | Open, Partially Filled or Filled. Always calculated from the signup count against the required headcount, never set by hand. |
| Closed | The one stored status. A coordinator closes a shift after its scheduled time, which locks it. |
| Timeline | The permanent history of a shift: creation, state changes, signups, cancellations and notes. |
| Alert | A shift within the next three days that is still Open or Partially Filled. |
| Roster | Every volunteer with the total hours from their signups across a program. |

## Shift states at a glance

| State | When it applies | New signups | Cancellations |
| --- | --- | --- | --- |
| Open | No active signups | Yes | Nothing to cancel |
| Partially Filled | Some signups, fewer than required | Yes | Yes |
| Filled | Signups have reached the required headcount | No | Yes |
| Closed | A coordinator closed it after its time had passed | No | No |

A cancellation lowers the count and the fill state is re-derived. Any other move is rejected by the server with a message that explains why.

## The ten required capabilities

| # | Capability | The rules that matter |
| --- | --- | --- |
| 1 | Accounts and roles | Email and password sign-in. At least a coordinator role and a volunteer role, enforced on the server. |
| 2 | Programs | Created with a name and description and editable later. Archive and restore. Archiving hides a program from default views without destroying its data or shifts. |
| 3 | Shifts inside programs | Each shift belongs to one program. Coordinators create, edit and delete shifts. Opening a program shows its shifts. |
| 4 | A shift lifecycle with rules | Open, Partially Filled, Filled, Closed. Signups only on Open or Partially Filled shifts, and never when the shift overlaps another one the volunteer already holds. Volunteer or coordinator can cancel. A coordinator closes a shift after its time, which locks out signups and cancellations. |
| 5 | Program membership | A volunteer must belong to a program before signing up for its shifts. Only a coordinator adds or removes members. Each volunteer sees one list of every program they belong to and every shift in them. |
| 6 | Finding shifts | One list across every program the viewer can see, with text search over program name and location, filters for program, fill state and date, sorting by date, start time or fill state, and pagination showing the total number of matches. All done on the server. |
| 7 | Recurring schedule and roster | Bulk-create shifts across a date range from a weekly pattern, optionally excluding holiday dates. The result reports which shifts were created and which dates were skipped, either as a holiday or because a shift already existed at that date and time. Export the roster as CSV. |
| 8 | Dashboard | Shifts this week, open shifts this week, signups made this week and shifts closed this week. A breakdown by fill state and by program. A chart of signups per week for the last eight weeks. |
| 9 | History you cannot rewrite | Every shift has a timeline of its creation, each fill-state change with old and new state, every signup and cancellation with who made it, and coordinator notes. Nothing in it can be edited or deleted, even by coordinators. |
| 10 | Understaffed shift alerts | A shift within the next three days that is still Open or Partially Filled appears in an alerts area, with a count badge in the navigation. A coordinator can dismiss it. If a cancellation drops a Filled shift back below full while its date is within three days, the alert returns. |

## Rules that must never break

- A fill state is never set by hand.
- A shift never has more signups than its required headcount.
- A volunteer never holds two signups whose time windows overlap, even across programs.
- A volunteer can only sign up for a shift in a program they belong to.
- A Closed shift accepts no signups and no cancellations.
- The timeline can never be edited or deleted.
- Every role rule is enforced by the server, whatever the interface shows.
- Every rejected action returns a message that explains why.

## What we are not building

The brief lists optional stretch ideas. None is required and none replaces a goal, so none is built before all ten goals pass their tests.

- Automated reminder messages before a shift
- A waitlist for Filled shifts
- Volunteer availability preferences and shift suggestions
- Group or team signups
- A public signup page for prospective volunteers
- Hour-based recognition milestones
- Mobile check-in at the start of a shift
- Substitute requests
- Multi-language shift descriptions

We are also leaving out email verification, password reset, notifications and support for more than one organisation.

## Deliverables and how it is judged

**Deliverables**

- A public GitHub repository with incremental commits.
- A live deployed application on a free tier, seeded with demo data, with demo credentials for each role.
- `SUBMISSION.md` with the links, credentials, stack, a goal checklist and closing answers.
- Five files under `docs/`: `architecture.md`, `schema.md`, `plan.md`, `decisions.md` and `ai-prompts.md`.
- No keys, passwords or connection strings in the repository, and a note if the host sleeps when idle.

**How it is judged**

- A working app is the floor. The record of judgement is what separates submissions: decisions, trade-offs, what was built first and what was left out.
- Git history is read to see the order of work. One giant commit scores zero.
- The AI prompt log must be honest, including prompts that produced wrong output.
- A follow-up call asks about specific decisions, so every piece of code must be explainable.
- Code structure and readability count for a small share.
- Eight goals done well beat ten done badly.

## What we are building it with

Next.js (TypeScript) on Vercel with a Supabase PostgreSQL database. PostgreSQL is the key choice, because the hardest rules map onto its constraints, transactions and row locks. The Blueprint has the full design.

## Gaps in the brief and the proposed answers

The brief is silent or ambiguous in these places. Each proposed answer is recorded in `decisions.md` once confirmed.

| Question | Proposed answer |
| --- | --- |
| Who creates accounts? | Coordinators are seeded. People register as volunteers only and see nothing until a coordinator adds them to a program. |
| What does "within the next three days" mean? | The local date from today to today + 3 in the organisation time zone, for a shift that has not ended. |
| Who sees alerts and who dismisses them? | Coordinators see all alerts and volunteers see those in their programs. Only coordinators dismiss, and a dismissal applies to everyone. |
| When can a shift be closed? | After its end time. |
| Can a headcount drop below the existing signups? | No. The edit is rejected. |
| What happens to signups when a shift is deleted? | They are cancelled with timeline events, and the shift is soft-deleted so its history remains. |
| Can anyone sign up for a past shift that is not yet closed? | Yes, so coordinators can backfill hours. Revisit if volunteers should be blocked. |
| What counts as "this week"? | Monday to Sunday in the organisation time zone. |
| What counts in roster hours? | The durations of active signups, including those on Closed shifts. |
| What counts as "signups made this week"? | Signups created during the week, including any cancelled later. |

## Definition of finished

- All ten goals can be demonstrated on the live site, as a coordinator and as a volunteer.
- Every illegal move returns a clear message.
- The rule tests pass: the concurrency test, overlap, the append-only timeline, and the alert that returns.
- The seeded demo shows every goal without any setup.
- The repository is public, with incremental commits and no secrets.
- The five docs and `SUBMISSION.md` contain real content that you can explain.

## Related documents

- **Blueprint:** the technical design (data model, rules, security, API, tests, deployment).
- **Work Plan:** the ordered phases and steps to build it.
