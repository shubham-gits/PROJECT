# UI/UX implementation verification

This report records the UI/UX implementation checkpoint with a local Next.js production build, disposable PostgreSQL 16.16, and Playwright MCP. At that checkpoint, the live health endpoint returned commit `f00c2ef`. [Final release verification](readme-compliance.md)

## Finding status

| Finding | Local outcome | Verification |
| --- | --- | --- |
| UX-01 Program tools | Fixed and verified | Coordinator landmarks, direct links to scheduling and membership tools, roster download, archived details, long labels and mobile focus. |
| UX-02 Shell | Fixed and verified | Compact signed-in navigation, visible alert count, current-page labels, skip link, keyboard menu and focus restoration. |
| UX-03 Sign-in return | Fixed and verified | A protected shift opened after sign-in. Native sign-in returned to a filtered list. Scope checks continued to apply at the destination. |
| UX-04 Archive policy | Fixed and verified | New one-off shifts, recurrences and signups stop during archive. Existing history and CSV remain available. Restoration reopens scheduling. |
| UX-05 Shift discovery | Fixed and verified | Accessible filter disclosure, applied summary, four status labels, sorting, paging, validation, Clear and back-to-results navigation. |
| UX-06 Program list state | Fixed and verified | Archived status survived reload and a direct URL. Archive and restore kept the selected view and restored focus. |
| UX-07 Shift closure | Fixed and verified | Early button disabled with the local close time, open-tab timing, safe initial dialog focus, cancellation and successful closure. The server refused closure when the browser clock was ahead. |
| UX-08 Route recovery | Fixed and verified | A delayed Dashboard read showed the loading fallback. A controlled timeline read failure exposed retry, which recovered after access returned. Missing and out-of-scope shift requests returned the same neutral HTTP 404. |
| TECH-01 Native sign-in | Fixed and verified | No-JavaScript sign-in handled invalid credentials and issued the secure application session on success. JSON auth, origin checks and rate limiting passed integration tests. |
| TECH-02 Favicon | Verified locally and on the final release | `/favicon.ico` returned HTTP 200 and an image on the local build and the hosted release `cafd643`. |
| TECH-03 Vitest format | Fixed and verified | `vitest.config.mts` retained the source alias. The complete suite ran without the configuration-loader warning. |

## Release checks

- **46 Vitest tests passed across seven files.** The integration fixtures covered account and role boundaries, archive behavior, shifts and membership, capacity and concurrent signups, overlap, closure, append-only history, recurrence, CSV, search and local calendar boundaries.
- **16 Playwright workflows passed.** They repeated the audit's ten application capabilities, including invalid forms and a simulated interrupted note save. The suite also verified deep-link return, native sign-in, archive behavior and recovery links.
- **57 visual captures** covered 19 desktop, tablet and mobile views. The five further 320 px views and dense 320 px fixtures fit without horizontal overflow. The selected screenshots are linked below.
- **Stale data checks** used independent sessions. A competing signup returned a capacity refusal and refreshed focus and controls. An archive changed the open signup page on refresh. A stale alert updated its row and navigation badge after another session filled the shift.
- **Live baseline** returned HTTP 200 on public home, login, register and health. Signed-out Dashboard redirected to login. The health response named the prior commit `f00c2ef`. Local mutations, load fixtures and permission tests used loopback only.

## Technical follow-through

### Database permissions

The disposable app ran with a non-owner role that had explicit grants, runtime-only RLS policies and neither schema creation permission nor RLS bypass. Sign-in, program and member changes, one-off and recurring scheduling, signup, cancellation, close, notes, alert reads and roster export worked. The two direct database API role fixtures read zero shift rows and lacked signup insert permission. The runtime role lacked timeline update permission. Review the hosted migration and runtime connection separately before applying this design to Supabase.

### Session and login retention

Ten thousand synthetic login-attempt rows occupied about 1.79 MiB including the index. In the fixture, 4,991 were older than 30 days and 166 fell within the active 15-minute window. Keep the seven-day session and browser sign-out behavior for the assignment. A 30-day cleanup horizon would preserve the failure window. Measure real volume and review revocation requirements before adding scheduled cleanup or server-side session state.

### Request and query cost

These are local service timings using the emitted app queries against fixtures with 5,000 or 25,000 shifts and three signup records per shift. The role grants were active. Search checks confirmed exact totals and chronological ordering. Dashboard checks confirmed eight weeks.

| Query | 5,000 shifts | 25,000 shifts |
| --- | ---: | ---: |
| One program | 3.0 ms | 5.7 ms |
| Broad contains search, first page | 16.8 ms | 120.0 ms |
| Broad contains search, deep page | 18.0 ms | 134.9 ms |
| Coordinator dashboard | 21.6 ms | 92.2 ms |
| Volunteer dashboard | 9.0 ms | 27.0 ms |

The read compositions below include identity and the header badge. First and warm numbers are the first sample and the median of six repeats on the same local connection. They exclude browser rendering and do not measure a hosted cold start.

| Route | Coordinator reads and first/warm | Volunteer reads and first/warm |
| --- | --- | --- |
| Dashboard | 3 reads, 102.5 / 104.3 ms | 3 reads, 29.9 / 28.8 ms |
| Program details | 6 reads, 24.7 / 22.8 ms | 5 reads, 23.5 / 17.0 ms |
| Alerts | 3 reads, 26.4 / 26.5 ms | 3 reads, 23.6 / 23.9 ms |

Broad discovery was the most expensive case. The exact count and broad text filter make it the first query to revisit at larger hosted data volumes. A 320 px browser rendered all 500 shifts, 180 members and 600 chronological events. The complete CSV retained all 180 member rows. Repeat navigations reached DOM ready in a median of 354 ms for the dense program and 171 ms for the timeline. Those measurements support keeping full lists for the demo.

## Selected visual comparisons

| View | Before | After |
| --- | --- | --- |
| Public home | [Mobile](screenshots/public-home-mobile.png) | [Mobile](screenshots/after/public-home-mobile.png) |
| Sign in | [Mobile](screenshots/login-mobile.png) | [Mobile](screenshots/after/login-mobile.png) |
| Coordinator Dashboard | [Desktop](screenshots/coordinator-dashboard-desktop.png) | [Desktop](screenshots/after/coordinator-dashboard-desktop.png) |
| Volunteer Dashboard | [Mobile](screenshots/volunteer-dashboard-mobile.png) | [Mobile](screenshots/after/volunteer-dashboard-mobile.png) |
| Coordinator Alerts | [Mobile](screenshots/coordinator-alerts-mobile.png) | [Mobile](screenshots/after/coordinator-alerts-mobile.png) |
| Archived program | [Mobile](screenshots/archived-program-detail-mobile.png) | [Mobile](screenshots/after/archived-program-detail-mobile.png) |

Additional captures show [a stale shift updating](screenshots/after/stale-filled-shift-mobile.png), [the loading state](screenshots/after/loading-dashboard-390.png) and [the retry screen](screenshots/after/route-error-mobile.png).
