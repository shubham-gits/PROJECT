# AI prompts

These entries record the prompts I used in order. The wording is lightly edited for clarity, with the original requests and constraints preserved.

## Reviewing the assignment

### Prompt

Review the Volunteer Scheduling project folder for my take-home assignment. Read the assignment brief, Build Blueprint, Project Info, Work Plan, CLAUDE.md, and the supporting files. Identify what is already done, check the blueprint against the brief, and tell me whether it is ready to implement or needs refinement.

### What I got

The audit found a planning-stage repository and a workable stack. It identified gaps in concurrent scheduling actions, database responsibilities, lifecycle edge cases, and the order of work. PostgreSQL behavior remained unverified.

### What was corrected

The first file inventory ran from the wrong location. The assistant reran it using explicit project paths and based the audit on the repository files.

## Setting the build workflow

### Prompt

Follow the blueprint and CLAUDE.md. When I ask you to move ahead, complete one small change at a time. Show me the change so I can review and commit it before we continue. Record the AI prompts I use for the assignment.

### What I got

We agreed to work in reviewable checkpoints and pause for my review and commit after each change.

## Starting the first checkpoint

### Prompt

Polish the wording of the prompts before adding them to the prompt log. Keep workdone.md updated as the work happens, and begin with a small step.

### What I got

The first change clarified where scheduling rules are enforced. The work log records the review and this documentation change.

## Continuing the blueprint review

### Prompt

Continue with the next small checkpoint under the review and commit workflow we agreed on.

### What I got

The blueprint now specifies when a signup counts existing bookings after acquiring the shift lock. The concurrency test describes the result we expect for five volunteers claiming one remaining spot.
