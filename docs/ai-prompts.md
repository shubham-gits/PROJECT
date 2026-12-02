# AI prompts

This chronological selection covers prompts from the Volunteer Scheduling build and review. The quotes preserve the requests and follow-ups from the conversation, with light spelling and grammar edits. The notes record the results, corrections, and checks.

## Planning and core scheduling

### Review the assignment and blueprint

> I need to build this for a recruitment process. Go through the folder first, including the work done, the blueprint, and CLAUDE.md. If the blueprint is solid, we can start. If it has gaps, let’s polish it first.

The review identified gaps in concurrent scheduling, the division of rules between the app and database, and lifecycle edge cases. The first file inventory ran from the wrong directory. The audit was rerun with explicit project paths before using it to revise the blueprint. [Build blueprint](../Volunteer%20Scheduling%20%E2%80%94%20Build%20Blueprint.md)

### Keep changes small enough to review

> Remember CLAUDE.md and follow the blueprint. When I say “move ahead,” don’t write the entire phase at once. I want to check the changes and commit them in small steps.
>
> Polish the prompts we add, and keep workdone.md updated as we go. Check with me before adding prompts.

The build moved in checkpoints, starting with the database responsibilities and the order of the signup capacity check. The blueprint specified that the service locks the shift before counting active signups. [Work log](../workdone.md)

### Start the actual build

> We’re done with the blueprint. Let’s move to the real work. Start with a small step.

The first step scaffolded the Next.js app with a root layout and a home route. The production build compiled, and the running local build returned HTTP 200 with the Volunteer Scheduling heading. Tooling and migrations followed in later checkpoints. [Scaffold checkpoint](../workdone.md#4-scaffold-the-nextjs-app)

### Decide whether the shadcn setup needs a decision entry

> Can we add what we tried with shadcn to decisions.md? Is that worth recording?
>
> Okay, we’ll skip that.

The setup stayed in the work log. The build compiled the chosen theme and the CLI resolved the expected component path. [shadcn setup](../workdone.md#6-set-up-shadcnui)

### Check the plan before recording the work

> Are we at a point to commit? I want small commits so the company can see how the work progressed.
>
> Commit them, and read plan.md before adding anything to it. I didn’t record the time for each step.

The plan records the build order and a 12-hour planning budget. It marks actual time as untracked because elapsed time was not recorded. [Working budget](plan.md#working-budget)

### Finish the database foundation and start authentication

> I’m approving these changes. Finish Phase 1, then start Phase 2 while I’m away. Keep the docs up to date. I’ll check the work when I return.

Phase 1 added the scheduling constraints, the derived fill-state view, and append-only shift history. PostgreSQL checks verified the constraints and history protections. The first authentication checkpoint added volunteer registration and checked password hashing, the fixed volunteer role, and duplicate emails. [Build order](plan.md#build-order)

### Review authentication and move to programs

> I’ve checked and reviewed Phase 2. Commit it and move to Phase 3.

The auth checkpoint verified five failed sign-ins per address within the 15-minute window, signed-session expiry and logout, and server-side role checks. The program checkpoint then exercised create, edit, archive, and restore while preserving shifts and memberships. [Authentication tests](../tests/auth.integration.test.ts) · [Program tests](../tests/programs.integration.test.ts)

### Continue the coordinator workflow before the next commit

> Done. Move ahead without committing yet.
>
> Once this is done, commit it and push it to GitHub, then show me a live demo of what’s working.

During the coordinator Programs work, the browser sent an empty archive request and the API returned HTTP 400. The handler was updated to accept an empty body for archive and restore. A rerun exercised create, edit, archive, and restore, and checked that keyboard focus returned to the selected program filter. This browser check used the local production build. [Coordinator Programs checkpoint](../workdone.md#35-add-the-coordinator-programs-screen)

### Move ahead to the signup lifecycle

> Commit this phase and move forward to Phase 5.
>
> Push it to GitHub and complete Phase 5. I’ll review the whole phase.

The signup, cancellation, and closure paths recorded their history in the same transaction as the change. Five PostgreSQL connections competed for the last spot. Exactly one succeeded. The tests also covered cross-program overlap, closure at the scheduled end, and rollback when a timeline event could not be written. [Lifecycle tests](../tests/shifts.integration.test.ts)

### Finish the dashboard and alerts phase before review

> Complete this phase. We’ll review it, then commit and push.

The dashboard returned the four weekly totals and eight signup weeks, including weeks with zero activity. On Alerts, dismissing an item lowered the badge and a qualifying cancellation brought it back. The browser checks used both roles, and the reporting tests checked the local Monday and Sunday boundaries. [Dashboard and Alerts checkpoint](../workdone.md#51-complete-phase-8-with-the-dashboard-and-alerts-screens)

## Deployment and browser review

### Move to the deployment checkpoint

> Commit this phase and push it to GitHub. Then move to Phase 10.

The preflight checked both Supabase poolers over verified TLS, six applied migrations, and the database-backed health endpoint. GitHub CI passed on the release candidate `b8262da`. [Hosted release checks](../workdone.md#56-start-phase-10-with-hosted-release-checks)

### Check why the hosted app is failing

> I deployed the project on Vercel. Check it using the browser.
>
> I’ve redeployed now. Check again.

The landing and sign-in pages loaded on the first deployment. The database health endpoint returned `INTERNAL_ERROR`, and the Vercel Production environment had no project variables. The redeploy returned a healthy database response and the expected Git SHA. A separate check found the demo accounts still needed to be seeded. [Deployment checks](plan.md#phase-10-deployment-settings)

### Seed the hosted app and check both roles

> Commit and push the deployment changes, then move to seeding.

The hosted seed added two coordinator accounts, twelve volunteers, and fourteen shifts covering all four fill states. Both demo roles signed in, opened their scoped dashboards and alerts, and signed out. The coordinator saw four alerts and the volunteer saw three. [Hosted seed check](../workdone.md#59-seed-supabase-and-verify-both-live-roles)

### Audit the app before redesigning it

> Start by exploring the codebase and the running application. Map the frontend, backend, database, APIs, authentication, and role workflows.
>
> Use Playwright to visit the accessible pages, interact with the buttons and forms, check console errors and failed requests, and capture desktop, tablet, and mobile screenshots. Don’t assume unfinished styling means functionality is broken.
>
> Before designing anything, give me a page-by-page inventory of controls, forms, tables, and loading, empty, success, and error states. Keep the application code and existing UI as they are during this review. Distinguish verified issues from suspected ones and say what couldn’t be tested.

The audit mapped both role journeys and reproduced browser issues, including a protected deep link losing its destination at sign-in and archived programs accepting manually created shifts. Workflow writes used disposable data. The first Playwright pass used imprecise dialog and volunteer selectors. The rerun identified the actual dialog role and option labels before recording the results. [Playwright audit](../assessment/functional-audit.md)

### Draft the UI plan and decide which changes to log

> Let’s start working on the UI/UX and then solve the findings. Draft a blueprint for the UI and the issues that need to be resolved.
>
> Start with the UI/UX. Add it to decisions.md if the choice is worth recording.

The audit recorded a 155 px header at 390 px wide. The UI pass brought it down to 65 px while keeping the alert count visible and moving the other navigation into a keyboard-accessible menu. That trade-off went into the decision log. [UI blueprint](../assessment/ui-ux-blueprint.md) · [Mobile navigation decision](decisions.md#decision-26--keep-alerts-visible-in-a-compact-mobile-header)

### Compare the Stitch dashboard references

> I’m giving you two Stitch folders with dashboard ideas. Check them out first and use anything that fits the app.

The references informed the weekly reporting layout and the placement of the chart beside the fill-state breakdown on desktop. The dashboard kept eight dated signup values and changed the chart from columns to horizontal bars on narrow screens. [Dashboard layout decision](decisions.md#decision-30--use-one-dashboard-with-a-responsive-signup-chart)

### Finish the blueprint and check the release

> Do everything in the blueprint, review it, and check it yourself. I’ll look through the completed work when I come back.

The release restored protected sign-in destinations and paused both manual and recurring shift creation during archive. Playwright exercised 16 workflows, including stale capacity, a delayed database read, and retry after a route error. All 46 Vitest tests passed on the local production setup. [Release verification](../assessment/implementation-verification.md)

### Decide how each role enters the app

> Can we make the dashboards more like the Stitch example? Can volunteer and coordinator login be separate?
>
> Use two sign-in buttons and role-specific forms.

Both forms use the same authentication service. The chosen role sets an expectation, and the server compares it with the stored account role before issuing a session. Playwright verified both sign-in routes and a rejected role mismatch. [Role entry decision](decisions.md#decision-35--give-each-role-its-own-sign-in-and-dashboard-view)

### Give reviewers enough demo data

> The notes say I need to add enough seed data for the company to test and review. Check whether we have enough.

The live checks showed both roles could sign in, with only a few upcoming days of sample shifts. The local seed grew to 20 shifts, with slots through day 14. A fresh disposable database had alerts for both roles on each simulated review day. A same-day rerun preserved row counts and a manual shift edit. [Seed fixtures](../scripts/demo-data.ts)

### Put the urgent work at the top

> Can we make the dashboard more engaging? Look at the two Stitch folders. I want alerts at the top, with things like the next shift coming up.

The coordinator view puts understaffed shifts before weekly reporting. The volunteer view highlights the earliest confirmed shift in the header and lists later commitments below it. Playwright checked both layouts at 320, 390, 768, and 1440 px, including alert links and empty states. [Dashboard priorities](decisions.md#decision-36--put-actionable-shifts-ahead-of-weekly-reports)

## Debugging and submission review

### Investigate missing coordinator actions and slow navigation

> In the coordinator view, I can’t find a Create shift option. The programs I’m adding don’t show up anywhere. Opening tabs sometimes takes 9–15 seconds. Fix these.

Creating a program from Archived left the new record hidden behind that filter. The initial fix started a route refresh at the same time as the Active tab switch. A Playwright test that held the refresh exposed the timing problem. The final version renders the saved program in Active before it starts refreshing. The Dashboard and Shifts page also gained a direct Create shift link.

The updated program tabs switched without a new server request. Sampled warm requests on the existing Vercel build took 76–234 ms. That check left the reported 9–15-second delay unverified. [Coordinator workflow](decisions.md#decision-37--reuse-the-shift-form-and-update-program-tabs-locally)

### Match the dashboard cards to their records

> Can we make the four buttons in this screenshot work? Read README.md and check everything strictly. Tell me what’s missing, incomplete, or done incorrectly.

The shift totals link to week-filtered results. Signup activity uses the signup creation date, and closures use the recorded close date. Playwright matched all four results to the dashboard totals for both roles. The audit also identified missing submission content and the loss of former members’ hours from the CSV. [README compliance audit](../assessment/readme-compliance.md)

### Fill the reviewer documents and decide the roster scope

> Fill in the architecture, work plan, and submission file. What should we do about the roster CSV?

The submission gained the verified demo entries and the goal checklist. The roster choice was to keep the existing three columns and include both current members and former volunteers with qualifying signup hours. Goal 7 stayed partial until the export was fixed and verified. [Architecture](architecture.md) · [Roster decision](decisions.md#decision-19--format-roster-hours-and-protect-spreadsheet-cells)

### Complete Goal 7 and verify the roster export

> Remove the “Remaining submission work” section from the plan. Can we complete Goal 7 now? The roster CSV should be done.

The export now includes current members and former volunteers with qualifying signup hours. Against the old query, two regression tests failed because former members were absent. Both passed after the change. Playwright downloaded an archived program’s CSV with 1.50 hours for a removed member and 0.00 for a current member without signups. It also verified one recurring shift creation and both skip reasons, holiday and duplicate. [Roster tests](../tests/programs.integration.test.ts) · [Roster decision](decisions.md#decision-19--format-roster-hours-and-protect-spreadsheet-cells)
