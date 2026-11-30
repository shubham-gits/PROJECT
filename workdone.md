# Work done

## 1. Repository and blueprint review

- Read the assignment brief, planning documents, CLAUDE.md, and submission templates.
- Confirmed that the repository contained the assignment and planning material. The app scaffold and migrations were still ahead.
- Identified gaps in concurrent scheduling, database responsibilities, lifecycle behavior, and verification. PostgreSQL and hosted connectivity remain unverified.

## 2. Clarify scheduling rule ownership

- Updated the Build Blueprint introduction and section 4 to match the transaction design in section 6. PostgreSQL enforces data constraints and derives fill state. Application services enforce permissions, membership, capacity, and lifecycle rules, and write timeline events with the corresponding change.
- Recorded the prompts and their outcomes in docs/ai-prompts.md.
- Compared the revised wording with the original draft and checked the prompt and work logs for accuracy. This checkpoint is ready for review.

## 3. Define how concurrent signups claim the last spot

- Specified Read Committed for signup. Lock the shift row first, then count active signups in a separate statement so the count sees the previous transaction's committed signup.
- Clarified the five-connection test. It checks for one success, four SHIFT_FULL errors, and a final count equal to capacity.
- Reviewed the transaction instructions against the test description. Running the test requires the PostgreSQL migrations and test environment.

## 4. Scaffold the Next.js app

- Added a minimal Next.js App Router app with strict TypeScript. The root layout defines document metadata and the home route renders the project heading.
- Added npm scripts for development, production build, and startup. The lockfile pins the resolved dependency versions. The generated Next.js type declaration stays out of version control.
- Verified that the production build passed TypeScript and prerendered the home route. Started the build locally and confirmed that the home route returned HTTP 200 with the Volunteer Scheduling heading.

### Reproduce the checkpoint

Run these commands from the project root with a Node.js version supported by `package.json`.

    npm ci
    npm run build
    npm run start

Open the local URL printed by Next.js. The home page should display Volunteer Scheduling. For development, run npm run dev instead.

## 5. Integrate Tailwind CSS

Added Tailwind CSS 4 through PostCSS and used it for spacing and typography on the starter page. Verified that the production build succeeds and serves the compiled utility styles.

## 6. Set up shadcn/ui

Initialized shadcn/ui with the neutral Radix Nova preset. Verified that the production build compiles the theme and that the CLI resolves the expected component path.

## 7. Set up Vitest

Added Vitest and verified the shared class-merging helper with `npm test`. The production build passed.

## 8. Set up Zod

Added Zod 4 and verified strict validation with a smoke check. The existing test suite and production build passed.

## 9. Add the PostgreSQL client

Added Postgres.js and verified client initialization and shutdown with the blueprint’s pool settings. The test suite and production build passed.

## Next checkpoint

Add bcryptjs.
