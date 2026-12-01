# Architecture

Answer each of these, in your own words, once the system has taken real shape.

- What are the moving pieces, and how do they talk to each other?
- Where does each piece run?
- What is the request path for one representative user action, end to end?
- What did you decide *not* to build, and why?

## Signup request path

1. `POST /api/shifts/:shiftId/signups` checks the request origin, reads the signed session, and loads the account from PostgreSQL. The service validates the request and determines which volunteer the caller can sign up.
2. The service opens a Read Committed transaction and locks the shift row. It checks the volunteer’s membership and the program’s archive status while holding the relevant rows until the transaction ends. It looks for an existing active signup before reading the active count from `shift_status`.
3. If a spot is available, the service inserts the signup. A database trigger copies the shift time window, and PostgreSQL checks it against the volunteer’s other active signups.
4. The service adds a `signup` event and records the old and new fill states when they differ. The API returns 201 after the transaction commits. A failure rolls back the signup and its timeline entries together.

The shift detail page reads the same server-side service as the detail API. Coordinators receive the active roster. Volunteers receive their own signup and the aggregate count after the service checks program membership. The page refreshes after a successful action so it displays the current derived state.
