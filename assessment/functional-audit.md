# Playwright exploration and functional audit

This is the pre-redesign baseline. See the [implementation checks](implementation-verification.md) and the [final release review](readme-compliance.md) for later results.

## Test environment

The public deployment resolved to commit [f00c2ef](https://github.com/shubham-gits/PROJECT/commit/f00c2efd998df1c07b0b2eb138fed9aeb0bb5ae4). Playwright MCP 0.0.86 drove headless Chrome through its navigation, diagnostics, screenshot and scripted browser tools. Full workflow tests used a production build from the same checkout on loopback with six migrations applied to a fresh PostgreSQL 16.16 cluster and the repository's demo seed. Form submissions used synthetic fixtures. Hosted browser checks used signed-out navigation. Hosted PostgreSQL 17.12 was examined with read-only catalog queries.

Runtime artifacts include [62 screenshots](screenshots/index.md) and [structured evidence](evidence.json). Viewports were desktop 1440 × 1000, tablet 768 × 1024, and mobile 390 × 844. Tablet and mobile used touch emulation. There was an additional 320 px reflow spot check and keyboard/dialog check.

## Route exploration

| Surface | Result |
| --- | --- |
| Public Vercel `/`, `/login`, `/register` | Each loaded and rendered its expected heading. |
| Public Vercel `/api/health` | HTTP 200, `status: ok`, SHA `f00c2ef`. |
| Signed-out `/dashboard`, `/programs`, `/my-programs`, `/shifts`, `/alerts`, and detail routes | Redirected to `/login`. The capture recorded the final login response as HTTP 200. |
| Coordinator | Dashboard, Programs, active and archived Program details, Shifts, Open/Partially Filled/Filled/Closed Shift details, and Alerts rendered. Direct access to My Programs showed the coordinator information state. |
| Volunteer | Dashboard, My Programs, scoped Program details, Shifts, Shift details and Alerts rendered. Direct access to `/programs` redirected to My Programs. |
| Missing and out-of-scope routes | An unknown path, missing shift and nonmember Program details returned 404 where tested. These outcomes enforce navigation and visibility boundaries. |
| Responsive matrix | Nineteen page variants at each of 390, 768 and 1440 px. No measured horizontal overflow or clipped controls. The five volunteer views checked at 320 px also stayed within the viewport. |

## Executed workflow checks

Fourteen acceptance checks passed. Two additional Playwright checks reproduced a usability limitation or an unresolved product rule. A first pass used imprecise dialog and data-option selectors. The rerun used the actual alert-dialog role, volunteer option label, and filter controls. The verified outcomes below are from the rerun.

| ID | Area | Result and evidence |
| --- | --- | --- |
| F01 | Registration | Pass. Navigated from the header, rejected an invalid email natively, submitted a new volunteer and saw registration success on Sign in. |
| F02 | Sign-in and initial state | Pass. Incorrect credentials showed uniform feedback. Both roles reached Dashboard and the new volunteer's My Programs list was empty. |
| F03 | Program CRUD and dialogs | Pass. Blank trimmed names were rejected. Create, edit, archive and restore worked. Escape closed the dialog and returned focus. Reload reset the Active/Archived filter. |
| F04 | Authentication and role scope | Pass. Normal signed-in requests confirmed a volunteer could not create a program and received 404 for a nonmember program. Adding membership made the program accessible with no coordinator controls. |
| F05 | Shift editing | Pass. Created fixture shifts and edited a duration. An authenticated read confirmed the saved value. The delete alert dialog opened and Keep shift preserved the record. |
| F06 | Signup, overlap and alerts | Pass. Volunteer and coordinator signup moved the shift through Open, Partially Filled and Filled. An overlapping signup returned a clear message. Dismissal lowered the count and cancellation restored the alert and badge for both roles. |
| F07 | Closure | Pass. The live UI explained early closure and closed a past local shift. It then showed a locked roster. The closed shift rejected another signup through the API. |
| F08 | Timeline and recoverable error | Pass. Both roles saw creation, signup, cancellation, transition and note history. Only the coordinator could add a note. An injected network failure showed an error, preserved the draft and recovered on retry. |
| F09 | Discovery | Pass. Used text, program/state/date filters, start-time sort, page size, next page, empty results and Clear. Exact totals and visible controls matched the tested result. |
| F10 | Recurring schedule | Pass. A reversed range marked the end-date field. The valid run returned one linked creation and two skips, one holiday and one existing slot. |
| F11 | Roster export and membership guard | Pass. Browser downloaded the CSV. Authenticated readback confirmed active and Closed shift hours. Volunteer export returned 403, and removing a member with an upcoming signup showed the guard message. |
| F12 | Dashboard | Pass. Both roles saw the four totals and both breakdowns. The chart rendered eight weeks with zero-filled weeks. |
| F13 | Logout and entry route | Pass for logout and access control. The session cleared and access redirected to Sign in. Sign-in after a protected deep link landed on Dashboard instead of resuming the original link. |
| F14 | JavaScript unavailable | Limitation reproduced. Native sign-in submits a form to a JSON-only handler, which returned HTTP 400 with a validation error. |
| F15 | Archived controls | Behavior confirmed. An archived program left default lists and blocked signup. It retained member controls and accepted a new manually created shift. Its recurrence control was absent. |
| F16 | Keyboard and narrow modal | Pass. The create-program dialog fit 320 × 780 and closed with Escape. The first Tab reached the brand link. Current-page navigation and skip-link semantics are tracked as gaps. |

## Feature inventory

| Assignment goal | Current status | Evidence in this assessment |
| --- | --- | --- |
| Accounts and roles | Implemented and verified | F01, F02, F04, F13. F14 documents the no-JavaScript limitation. |
| Program management | Implemented and verified | F03, F15. |
| Shifts inside programs | Create and edit verified. Delete is implemented with a confirmation flow. | F05 opened and cancelled the dialog. Deletion submission was outside this non-destructive assessment. |
| Shift lifecycle | Implemented and verified on representative transitions | F06 and F07. A fresh concurrent capacity race was outside the browser run. |
| Membership | Add, visibility and the removal guard verified | F04 and F11. Successful removal of a membership was outside this non-destructive assessment. |
| Finding shifts | Implemented and verified | F09, route captures and URL parameters. Start-time sort was exercised in this audit. |
| Recurring schedule and CSV | Implemented and verified | F10 and F11. |
| Dashboard | Implemented and verified | F12, both roles and all three viewports. |
| Shift timeline | Implemented and verified | F08. Read-only catalogs also confirmed two application triggers on the history table. |
| Alerts and reset | Implemented and verified | F06, both role views, and shared badge. |

Subject to the documented coverage limits, the tested interactions found no blocking defect with JavaScript enabled. The verified gaps and technical risks have their own [prioritised list](findings.md).

## Diagnostics and coverage limits

- No uncaught page errors or HTTP 5xx responses were observed in the responsive and final workflow captures. A favicon request returned 404 locally and on Vercel. Other observed HTTP errors included the intentional 400, 401, 404 and 409 checks.
- The responsive run recorded 32 aborted requests. The final workflow run recorded 20 aborted requests around navigation or state refresh, and one deliberately blocked note request. Tested operations were confirmed by UI state or readback. The capture cannot attribute every abort to one framework mechanism.
- A local sample of 57 loaded pages reported document TTFB between 12 and 49 ms. This is a warm loopback measurement against a small fixture. It provides a local baseline and does not establish production latency or a load limit. Existing larger SQL benchmark evidence is documented in [schema.md](../docs/schema.md#at-100-the-data).
- Production build, lint and type checking passed. Four selected unit test files passed, with seven tests total. A Vite configuration-loader warning appeared. The PostgreSQL integration suite was excluded from this run because it resets fixtures.
- Production authenticated mutations, permanent or soft deletion, successful membership removal, a fresh concurrency race, live clock-transition tests, forced hosted database outages, rate-limit exhaustion, Safari and Firefox engines, real mobile devices, and manual screen-reader testing were outside this audit. Existing [test sources](../tests) and the [earlier release walkthrough](../docs/plan.md#phase-10-live-walkthrough) supply historical evidence for some of these cases.
