# Findings and development priorities

These findings describe the baseline app. The [execution report](functional-audit.md) defines the test boundaries, and [implementation verification](implementation-verification.md) records the outcomes of the fixes.

## Verified findings

| ID | Priority | Finding | Impact and next step |
| --- | --- | --- | --- |
| UX-01 | High | Coordinator Program details put the shift list, New shift, Recurring schedule, roster and member form in one vertical flow. All content fits horizontally at 390 px. | High-frequency member and scheduling actions require substantial scrolling on mobile. Provide clear section navigation and task hierarchy while keeping exact program scope. [Mobile Program details](screenshots/coordinator-program-detail-mobile.png) |
| UX-02 | High | The shared header reaches 155 px on the 390 px signed-in screens and has no current-page semantics. The first keyboard stop is the brand link. | Use compact responsive navigation, an active item, a keyboard skip link and descriptive alert count. Evaluate target spacing while retaining affordances and focus indicators. [Mobile Alerts](screenshots/volunteer-alerts-mobile.png) |
| UX-03 | High | Visitors who open a protected deep link lose it at the sign-in screen and land on Dashboard after login. | Preserve an allowed in-app destination and test both roles, including unavailable routes. [F13](functional-audit.md#executed-workflow-checks) |
| UX-04 | High | Archived programs hide recurrence and block new signups, yet retain New shift and membership controls. The local coordinator successfully created a manual shift in an archived program. | Resolve intended archive semantics for each write action before deciding whether the UI should explain or hide it. The brief requires preservation and default-list exclusion. It leaves some archived coordinator operations undefined. [F15](functional-audit.md#executed-workflow-checks) |
| UX-05 | Medium | The shift search form occupies much of the first tablet viewport, with eight controls above results. State labels use different visual treatments across discovery, program rows, shift detail and alerts. | Show the most useful filters first and group secondary controls on narrow layouts. Standardise state labels and count displays. [Tablet Shifts](screenshots/coordinator-shifts-tablet.png) |
| UX-06 | Medium | Coordinator Active/Archived filter selection resets on reload. Search filters already persist in the URL. | Keep list state addressable and restorable. Verify browser Back, reload and shareable URLs. [F03](functional-audit.md#executed-workflow-checks) |
| UX-07 | Medium | Close shift is actionable before the shift ends and relies on post-submit rejection to explain availability. After the end time, one click locks the roster. | Expose eligibility and consequence sooner. Consider a deliberate confirmation while preserving the server guard. [F07](functional-audit.md#executed-workflow-checks) |
| UX-08 | Medium | The UI renders the default 404 with the shared header. The source tree has no application-owned route error boundary or loading component. | Add route recovery and intentional loading feedback as part of the shell. Keep missing and inaccessible resources indistinguishable. The current checks covered the default 404 and form failure feedback. [404](screenshots/not-found-desktop.png) |
| TECH-01 | Medium | The sign-in form submits with the browser's default encoding when JavaScript is disabled. The JSON-only handler returns HTTP 400 and a raw API error. | Decide whether this release requires a native form fallback or a clear JavaScript-required state. The normal JavaScript sign-in flow works. [F14](functional-audit.md#executed-workflow-checks) |
| TECH-02 | Low | Chrome requested `/favicon.ico` and received 404 in both local and hosted browsing. | Add a project icon through the framework's standard metadata route. |
| TECH-03 | Low | The selected Vitest run passed with a future configuration-loader compatibility warning. | Review the configuration file format before moving to the future loader default. [Vitest config](../vitest.config.mts) |

## Technical risks from source and catalog review

| Area | Observed basis | What remains to measure or decide |
| --- | --- | --- |
| Database privilege | The hosted application connection owns nine project tables and bypasses RLS. The system enables RLS with no policies and performs application role and membership checks. | Review least-privilege application grants and separation from migration ownership before broader production use. The scoped checks reported no unauthorised data exposure. |
| Session and login operations | Sessions are signed, seven-day cookies. Sign-out clears the cookie. Security checks read the actual role per request. Login attempts are stored per normalised email. | Decide whether server-side revocation and expiry/retention of old attempt rows are needed for this deployment. This audit covered ordinary product flows. |
| Page-read fan-out | The root header loads the user and alert count, while routes load their own scoped view data. The client uses one Postgres.js connection per runtime client. | Profile request-local reuse and measure cold or concurrent requests before adding client refresh or polling. |
| Shift discovery and reporting | Search does case-insensitive contains matching. Exact count and deep offset read all matching shifts. Dashboard history aggregates across eight weeks. | Previous fixture SQL medians were 2.6 ms for a filtered coordinator list, 28.3 ms for the broad first page and 38.0 ms for the coordinator dashboard. Remeasure at realistic scale before changing pagination, queries or indexes. [Recorded SQL benchmarks](../docs/schema.md#at-100-the-data) |
| Program and timeline size | Programs can be loaded with archived rows. Program details, roster and timeline are currently unpaged for the scoped program or shift. | Test large real fixtures before introducing visual aggregation, truncation or paging. Preserve complete history and CSV export. |
| Consistency over long sessions | Form components refresh their current rendered data after successful mutations. Concurrent users can change capacity, archives or alerts before another action is attempted. | Keep rejection messages and server refresh behavior in the redesign. Design for stale views with explicit retry/refresh states. |
| Destructive and concurrent paths | Earlier tests cover soft deletion, concurrency and immutable history. This audit opened and cancelled the delete dialog and ran a non-destructive subset. | Include the full isolated integration suite and destructive-control safeguards in the next approved regression pass. |

All ten assignment capabilities have an implementation. The directly observed gaps are in navigation state, feedback, responsive hierarchy and archive semantics. The prioritisation below preserves feature and role scope.

The [implementation verification](implementation-verification.md) records the resolution and evidence for each finding, plus the hosted rollout items.

## Recommended development order

1. **Lock down behavior.** Resolve UX-04, define the permitted archive actions, and preserve the existing access, closure, signup, timeline and alert contracts. Capture a repeatable baseline for each major workflow.
2. **Fix the shared experience.** Establish the navigation and component patterns, a compact small-screen shell, current-page and skip semantics, return-to navigation, and consistent feedback and status styles.
3. **Improve the busiest screens.** Make Program details scannable and give timely access to scheduling and members. Simplify narrow shift discovery and improve the detail page action hierarchy. Check both roles.
4. **Polish dashboard, alerts and account states.** Fit the chart and summary on narrow screens, preserve zero weeks and scoped counts, and handle empty, error, loading and success states explicitly.
5. **Re-verify before release.** Compare all routes against the screenshot baseline. Run keyboard, high zoom, cross-browser and full isolated integration tests. Measure production cold/warm behavior and representative database load before tuning infrastructure.
