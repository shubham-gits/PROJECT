# Decisions

Log the decisions that actually shaped this codebase — the ones where a real alternative existed and
you picked one. At least five entries. For each: what you chose, what you rejected, and why. At least
one entry must be a decision you later reversed — say what changed your mind. It can be any entry
below, not necessarily the last one; add a **Later reversed:** line to whichever one it is.

## Decision 1 · Use PostgreSQL for scheduling integrity tests

I chose to run the scheduling integrity tests with Vitest against a disposable PostgreSQL database. I considered SQLite and database mocks because they would make local setup faster.

Preventing overbooking depends on PostgreSQL row locks and transaction behavior. Preventing overlapping signups depends on a PostgreSQL exclusion constraint. The integration tests need real migrations and separate connections to verify both behaviors. That adds a database setup step locally and in CI.

The integration tests are planned. The current Vitest test covers the shared UI utility.

## Decision 2

- **Chose:**
- **Rejected:**
- **Why:**

## Decision 3

- **Chose:**
- **Rejected:**
- **Why:**

## Decision 4

- **Chose:**
- **Rejected:**
- **Why:**

## Decision 5

- **Chose:**
- **Rejected:**
- **Why:**
