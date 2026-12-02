# UI/UX development blueprint

This is an implementation brief for the existing volunteer scheduling workflows. It follows the [assignment requirements](../README.md), [verified browser behavior](functional-audit.md), and [findings](findings.md). Treat role, archive, closure, signup, and time-zone rules as acceptance criteria for the new UI.

The [implementation verification](implementation-verification.md) records the completed UI checks. The [final compliance audit](readme-compliance.md) covers the deployed reviewer experience.

## Navigation and screen hierarchy

| Entry | Primary destinations | Rules for the next UI |
| --- | --- | --- |
| Signed out | Landing, Sign in, Register | Preserve predictable home and account links. Add a keyboard skip link and a recognisable document title and icon. Explain volunteer registration in one line. |
| Coordinator | Dashboard, Programs, Shifts, Alerts, Sign out | Highlight the current page visually and with `aria-current`. Keep the alert count visible. Make shift creation and member management discoverable from Program details. |
| Volunteer | Dashboard, My Programs, Shifts, Alerts, Sign out | Keep this scope visible in navigation. Preserve membership checks at every entry and hide coordinator-only actions. |
| Program → Shift | Program list → Program details → Shift details → Timeline | Use a consistent back link that returns to the relevant program and, when feasible, the previous search context. Preserve links to archived programs and historical shifts for users with access. |
| Small screens | Same destinations in a compact responsive header | Preserve account and alert access, keyboard operation and clear focus. Avoid multiple rows of top-level links consuming the first screen. |

## Page-by-page inventory

| Page and role | Components and data to preserve | Proposed UI/UX work |
| --- | --- | --- |
| `/` signed out | Shared header, product name, sign-in link. Signed-in users redirect to Dashboard. | Explain the scheduling purpose in a short line. Give Sign in clear priority and keep volunteer registration easy to find. Keep the page fast and simple. |
| `/login` signed out | Email, password, submit, registration link, account-created notice, invalid credentials, rate limit and network errors. | Use one account form pattern, announce errors, retain email safely and preserve intended destination for allowed protected links. Give the submitting state an accessible announcement. |
| `/register` signed out | Full name, email, password, minimum length, submit, sign-in link, duplicate email and validation. | Show that the account is for a volunteer and joining a program requires a coordinator. Keep hints adjacent to inputs, password-manager autocomplete and successful transition to sign-in. |
| `/dashboard` both roles | Week range and time zone, four KPI tiles, eight-week signup chart, shift state breakdown and program breakdown with detail links. | Strengthen hierarchy between totals and supporting data. Keep explicit zero values and usable chart text. Test whole labels at 320 px and zoom. Add role-specific context to empty views. |
| `/programs` coordinator | Active/Archived toggle with counts, program cards, create/edit dialogs, archive/restore confirmations and feedback. | Use a shareable and restorable program-status filter. Make archive/restore consequences explicit. Leave program names and current status readable at small widths. |
| `/my-programs` volunteer | Membership-scoped program cards, include/hide archived, empty state and detail links. Coordinator direct access currently shows an informational state. | Clarify why a new account may see no programs and where to ask for access. Keep the archive filter understandable. Review whether the coordinator informational state should provide a direct Programs link. |
| `/programs/:programId` both roles | Back link, name, description, archive badge, scheduled shifts with fill and headcount. Coordinators also have create/edit/delete shift, recurring generation/report, membership list, add/remove and roster CSV. | Give quick access to Shifts, Schedule and Members sections, especially on mobile. Separate read-oriented and write-oriented content using section navigation or accessible disclosures. Resolve which manual actions remain valid on archived programs before presenting controls. Keep the roster and calendar usable without nested horizontal scrolling. |
| `/shifts` both roles | Search, program, fill state, date range, date/start/fill-state ordering, direction, page size, result total, row links, state and counts, previous/next. | Prioritise search and results. Group secondary filters on narrow screens and show active filter summaries. Preserve URL-based filtering, total and ordering. Add clear empty and out-of-range recovery. Avoid changing the default results or history visibility without approval. |
| `/shifts/:shiftId` both roles | Back link, date and time zone, shift location, state and count, user's signup or coordinator roster, signup/cancel/close, timeline and coordinator note. | Place schedule, availability and primary role action above supporting detail. Explain unavailable signup and closure reasons inline. Give roster and timeline clear, separate scopes. Keep actor, timestamps and transitions accessible, and preserve the read-only history. |
| `/alerts` both roles | Time-window explanation, count, understaffed cards, linked shift details, fill state, headcount, coordinator dismiss, zero alerts and errors. | Make remaining need and urgency obvious in each row. Keep the header badge and page count synchronised, announce updates and focus the list after a dismissal. Clarify that dismissal applies to everyone. |
| Default 404 | Generic status and shared header; triggered by unknown routes and out-of-scope resources. | Offer a recovery action using role-appropriate home or Dashboard. Use the same public copy for missing and inaccessible resource IDs so the UI preserves access boundaries. |
| Response-only routes | JSON APIs, health and roster CSV. | Preserve route contracts. Keep the CSV accessible through its action from Program details. No new visual pages are needed for these endpoints. |

## Form inventory

| Form or action | Inputs and controls | Required feedback |
| --- | --- | --- |
| Sign in | Email, password, submit and register link | Native validation, uniform credential error, rate limit, network retry, submitting and successful route change. |
| Register | Full name, email, password and submit | Password requirements, duplicate email, invalid field messages, account-created success and the Sign in route. |
| Program create/edit | Program name, description, Save, Cancel | Trimmed/required validation, busy state, dialog focus return and a success notice. |
| Program archive/restore | Named confirmation with Cancel and confirm | Explain unchanged history and memberships. Maintain focus as the item moves between Active and Archived. |
| Shift create/edit | Calendar date, start time, duration in minutes, volunteers needed and location | Asia/Kolkata guidance, duplicate slot, invalid fields, overlap and capacity protections, save notice and refreshed schedule. |
| Shift deletion | Named alert dialog with schedule and impact, Keep shift and Delete shift | Keep focus on the safe action initially, state effects on active signups and show the recoverable service error if the request fails. |
| Recurring schedule | Inclusive from/through dates, weekday, start time, duration, headcount, location, optional holiday dates | Calendar/date input errors, range limit, valid weekday, duplicate and holiday reasons, no matching occurrence, linked creation report and retry. |
| Membership add/remove | Volunteer email, Remove member confirmation | Unrecognised email or existing membership, upcoming signup guard, status notice and predictable focus. |
| Shift search | Text, program, fill state, start/end date, sort, order, page size, Apply and Clear | Announce result counts and change of page, validate dates, retain filters on pagination, reset filters and explain an empty list. |
| Sign up/cancel | Volunteer self-action or coordinator member selection, cancel action on the applicable signup | Current state and count, capacity/overlap/archive/closure feedback, mutation progress and reading focus after change. |
| Close shift | Coordinator action with roster-lock consequence | Explain availability before end time. Confirm deliberate closure, report server refusal and update the status and roster controls when closed. |
| Coordinator note | Plain-text textarea and Add note | Required text and limit, confirmation, retry with draft preserved. No edit or delete action in the timeline. |
| Dismiss alert | Named coordinator-only row action | Update visible counts, move focus sensibly, provide retry for errors and reflect reappearance after applicable cancellation. |

## Components and data views

- Shared application shell, page title, role-aware navigation, account action, alert badge, skip link, back link, route loading and recoverable error states.
- One visual grammar for action, secondary action, danger action, disabled state, focus, busy spinner, field, helper text, field error, notice, empty-state and dialog footer. Use semantic role and status text alongside color.
- Program cards with status toggle, shift rows or cards with consistent state and capacity, membership rows with email and removal action, and scoped signup rows. Add compact section navigation before considering extra table components.
- Dashboard cards for shifts this week, open shifts this week, signups made this week, and shifts closed this week. Retain breakdowns by all four states and by program, and a textual equivalent for the eight-week chart.
- Preserve filters, matching count and pagination as one reusable result region. Keep total and page position visible on small screens while using URL parameters as the shareable state.
- Timeline with semantic chronology, actor, timestamp, state transition and note. Alerts with shift context, state, headcount, remaining need and one clear action per row.

## Responsive and state acceptance

Design at 390 px, with explicit checks at 320, 768 and 1440 px. Use a compact header and comfortably spaced controls. The current signed-in header reaches about 155 px at 390 px. In a sample measured on the coordinator dashboard, the header was 65 px at 1440 px and 111 px at 768 px. Verify navigation, program controls, charts, and dialogs at increased text size. Keep forms in reading order and a usable date/time control at mobile widths. Use cards or wrapped data rows where current lists already work. Keep chronological or program order consistent across layouts.

| State | Acceptance |
| --- | --- |
| Route loading | Preserve page hierarchy where practical and avoid presenting a blank result as an empty one. Use a meaningful status for slow transitions. |
| Form busy | Keep the submitted value visible, block duplicate submits locally, announce progress and use the server response as the source of truth. |
| Empty | Distinguish no program memberships, no shifts, no matching results, no alerts, and zero weekly metrics. Give a relevant next action. |
| Success | Announce the result once, then update state, badge, count and history without losing focus or filter context. |
| Validation and service error | Associate field messages with controls, preserve editable values, give a meaningful action and keep the role boundaries. |
| Restricted or historical | Keep text clues for archived, Filled and Closed states. Use role-appropriate actions and make reasons for unavailable actions visible earlier. |
| Unexpected failure | Add a scoped recovery page or retry action for failed server reads and keep a safe support identifier where available. |

## Development gates

- Start with invariant tests for authentication, roles, membership scope, signup limits, overlap, time zones, closure, timeline append-only rules, CSV totals and alert reappearance.
- Implement the shared shell and component states before reworking dense pages. Preserve keyboard and mouse behavior at dialog boundaries.
- Prioritise Program details and shift search on mobile. Re-check the existing control surface after each screen change.
- Finish with regression coverage across both roles and viewport sizes, then confirm the live deployment, sample payload and demo paths.

## Implementation sequence

Review one checkpoint at a time. Keep the [audit screenshots](screenshots/index.md) and [workflow checks](functional-audit.md#executed-workflow-checks) as the baseline. At each checkpoint, review the focused diff, record which checks ran and what changed, and append the result to the work log before committing. Start with the shared interface and follow it with targeted behavior fixes.

### Interface checkpoints

| Checkpoint | Implementation | Review gate |
| --- | --- | --- |
| 1. Shared shell | In [the root layout](../src/app/layout.tsx) and [site header](../src/components/site-header.tsx), add a skip-to-content link, current-page indication and a compact small-screen header. Keep role-aware links, sign-out and a named Alerts count connected to server data. Use one line for brand, alerts and the menu at mobile widths where they fit. Keep account details and sign-out in the menu. Reuse the current Tailwind styles and accessible menu primitives from the stack. | On both demo roles and signed out, compare 320, 390, 768 and 1440 px. Verify keyboard order from the skip link, menu opening and closing, focus restoration, current page and alert count. Compare with the measured 155 px signed-in header at 390 px. |
| 2. Shared controls and feedback | Define a small visual baseline in [the current styles](../src/app/globals.css) and existing components. Retain the emerald accent, neutral surfaces and slate text. Standardise hierarchy, focus, spacing, fields, status chips, panel headers and action emphasis. Use text with color for all four shift states. Apply the shared styles to the first two consumers before extracting further components. | Compare the same state on search, program and shift details. Check long labels, keyboard focus, high zoom, contrast, pending and control-disabled states. Keep the current status names and capacity counts. |
| 3. Program lists and details | Give the coordinator's Program details direct navigation to Shifts, Schedule and Members. Put the schedule forms and membership tools within their relevant sections. Give the volunteer version a concise shifts-first layout. Align coordinator program cards, Active/Archived states, the volunteer empty state and the archived banner. Keep current section actions during this layout pass. | At 390 px, reach the recurring form, member form and roster download without scrolling through unrelated sections. Verify both roles, archived detail, dialog focus, no-membership state and a long program name. |
| 4. Shift discovery and detail | Keep search and results easy to reach on mobile. Group secondary filters with active filter summaries, preserve applied query fields and page total, and show Clear and pagination near the result region. On shift detail, place date, time, availability and applicable action before roster and timeline. | Retest keyword, program, state and date filters, all three sorts, paging, empty and out-of-range results, Clear and browser Back. Compare Open, Partially Filled, Filled and Closed detail views for both roles. |
| 5. Dashboard, alerts and accounts | Bring the four weekly totals, state and program breakdowns, eight-week signup chart, alert list and account forms into the same visual system. Prioritise the next shift action, keep readable week labels and chart values, announce alert updates, and give actual empty and failure states their own copy. | Compare a populated coordinator and an empty or sparse volunteer account. Verify chart labels and zero weeks, volunteer registration, error feedback, sign-out, and badge updates following a dismissal and cancellation. |

For the first checkpoint, start with the root layout and shared header. Leave the page-by-page layout, auth flow and database work for their own checkpoints. Capture one signed-out and two role-specific before/after examples at 390 px and one at desktop width. Check header and menu keyboard behavior before expanding the scope.

### Behavior fixes and audit closure

Once the interface checkpoints are reviewed, tackle sign-in return and the HTML fallback first. Then address list state, closure confirmation and the archive rules in separate changes. Finish with route recovery, the app icon and the Vitest configuration. The fixes for visual and navigation findings are verified during their interface checkpoints.

| Finding | Planned change | Evidence that closes it |
| --- | --- | --- |
| [UX-01](findings.md#verified-findings) | Move frequent coordinator actions into named Program details sections in checkpoint 3. | From the start of the page, reach New shift, Recurring schedule and Members with the expected order and no horizontal overflow on either role's view. |
| [UX-02](findings.md#verified-findings) | Deliver the responsive shell in checkpoint 1. Mark the section visually and expose current-page semantics when the link represents the current page. | First Tab reaches the skip link, which moves focus to main content. The mobile menu is keyboard operable and restores focus. Visible and accessible alert counts agree. |
| [UX-03](findings.md#verified-findings) | Preserve the intended protected route through Sign in, including applied search parameters. Accept only validated internal page destinations. Reapply the target page's role and membership guards after authentication. Keep Dashboard as the default when there is no valid destination. | A scoped shift or filtered list opens after sign-in. Missing, out-of-scope and ineligible destinations follow the existing safe fallback or 404 behavior. Auth and API endpoints cannot become return targets. |
| [UX-04](findings.md#verified-findings) | Apply the agreed archive matrix below in both the UI and the schedule services. | An archived program stays out of default lists and alerts. Its histories, roster export and membership scope are preserved. The UI and API agree on which writes are available, including eligible actions after restore. |
| [UX-05](findings.md#verified-findings) | Use consistent state chips from checkpoint 2 and responsive search controls from checkpoint 4. | Results are easy to find at 390 and 768 px. Role-scoped filtered totals, keyboard interaction and state names match the baseline. |
| [UX-06](findings.md#verified-findings) | Store the coordinator's Active/Archived selection in the URL. Preserve the current default and maintain focus when archive/restore moves an item. Keep the volunteer filter behavior. | Reload, Back and pasted URLs reproduce the same view. The app restores the selected state after a successful mutation and handles an empty filtered list. |
| [UX-07](findings.md#verified-findings) | Show the eligible close time and why the action is unavailable. Present a confirmation when closure is eligible. Keep server checks authoritative if the displayed state becomes stale. | Before end time there is visible guidance. A detail page open through the end-time boundary can expose the now-eligible action. The coordinator can close or cancel the confirmation. After closure the roster and edits remain locked as defined today. |
| [UX-08](findings.md#verified-findings) | Add contextual loading and error recovery to signed-in route segments and a neutral 404 recovery link. Keep busy, empty, validation and unexpected failure states distinct. | Exercise a delayed read, a controlled failure, retry, a missing shift and an out-of-scope shift. Neither 404 exposes protected resource details. |
| [TECH-01](findings.md#verified-findings) | Provide a clear HTML sign-in flow when JavaScript is unavailable. Prefer reusing the existing sign-in service through a form-compatible server entry point, with the JSON route kept for current callers. Carry the validated return destination and retain existing rate limit, cookie and origin behavior. | Test JavaScript on and off. Valid credentials create the same secure session and navigate appropriately. Invalid credentials show readable form feedback. |
| [TECH-02](findings.md#verified-findings) | Add the app icon through the existing Next.js metadata conventions. | The icon loads without a 404 on the local production build and the reviewed deployment. |
| [TECH-03](findings.md#verified-findings) | Use an explicitly ESM Vitest config, keeping the existing alias. Make this a tooling-only change. | The selected unit files and full disposable PostgreSQL suite run, and the configuration-loader warning is gone. |

### Proposed archive behavior

The release brief defines visibility and signup behavior for archived programs. Use the narrowest consistent change to the scheduling controls.

| Action | Recommendation while archived |
| --- | --- |
| Read details, shifts and history or export the roster | Available within existing role and membership scope. Default lists, dashboard and alerts continue to exclude archived programs. |
| Create a manual or recurring shift or add a signup | Block in the relevant services. Show that the coordinator can restore the program before scheduling new shifts. |
| Edit program details, manage members, or work with an existing shift | Keep current rules for editing, deleting, cancelling, closing and adding notes. Apply existing membership, capacity and closure safeguards. |
| Restore | Coordinator can restore the program, its existing shifts and memberships. |

Review this draft policy before the archive fix. Both shift creation paths already share a program-lock helper, so the guard should be enforced there or at their shared layer with the same transaction ordering. Keep signup protection in its current transaction.

### Technical risk follow-through

| Audit risk | Work and completion evidence |
| --- | --- |
| Hosted database privilege | In a separate preview or disposable database, test a dedicated runtime role with explicit table permissions and a separate migration role. Design database access for the runtime role alongside RLS. Verify normal app paths, that the runtime role cannot perform schema changes, and that direct anonymous and authenticated database API roles remain denied. Document and review the permission change before touching the hosted configuration. |
| Session lifecycle and login retention | Measure login-attempt row growth and confirm requirements for revocation. Propose a retention period that preserves active failure windows. Define the behavior and test scope before adding cleanup or persistent session state. Record the accepted expiry/revocation model and disposal path. |
| Page-read fan-out | Measure database query counts and timings for a cold and warm Dashboard, Program details and Alerts request under both roles. Reuse request-local identity or view data only where measurements show repeated work. Recheck scope and count correctness. |
| Shift search and dashboard cost | Repeat the existing [SQL benchmarks](../docs/schema.md#at-100-the-data) at representative and larger sizes. Include broad contains-search, deep pages and coordinator dashboard history. Document the largest cost and test results, ordering and totals against any adopted optimisation. |
| Program and timeline size | Test long program, roster and event lists at mobile widths. Add scoped paging or incremental rendering only if the measured rendering or query cost warrants it. Preserve all records, complete export and timeline order. |
| Stale data after mutations | Test a stale open shift, a freshly archived program, and a stale alert in two isolated browser contexts. Check that mutation refusals explain the current state and that refresh restores the correct counts, controls and focus. |
| Destructive controls and concurrency coverage | Exercise cancellation, last-spot competition, the soft-delete confirmation, membership removal and immutable timeline using existing integration tests and disposable fixtures. Record outcomes separately from hosted public smoke tests. |

A technical risk is closed when the measured evidence supports a documented decision or when an approved mitigation has passed its regression check. Keep unmeasured risks visible in the plan.

### Release gate

- Compare both roles and signed-out views against the three viewport screenshot sets, with 320 px and keyboard checks on the shell and dense screens.
- Run lint, type checking, the existing unit and isolated PostgreSQL integration suite, the production build and the live workflow smoke checks. Use Playwright MCP to repeat the affected [browser workflows](functional-audit.md#executed-workflow-checks) and capture before/after evidence.
- Retest all ten assignment goals, including role/membership scope, fill state, overlap, archive visibility, closure, alert return, recurrence reports, CSV totals and append-only events. Preserve server paging, Asia/Kolkata semantics and both demo role paths.
- Track each finding as open, fixed and verified, or closed by a documented decision. Review the changes in small commits before deploying and confirm the live health response reports the intended commit.
