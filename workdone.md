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

Run these commands from the project root with Node.js 22 or later.

    npm ci
    npm run build
    npm run start

Open the local URL printed by Next.js. The home page should display Volunteer Scheduling. For development, run npm run dev instead.

## Next checkpoint

Add Tailwind CSS and verify that the starter page can use it.
