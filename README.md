# Neuron

A volunteer management system for BC Brain Wellness Program.

<!-- GETTING STARTED -->

## Getting Started

To get a local copy up and running follow these simple steps.

## Prerequisites

- [**Node.js**](https://nodejs.org/en/download) and a [pnpm](https://pnpm.io/installation)
- [**Docker**](https://docs.docker.com/desktop/) for local Postgres + Redis (install Docker Desktop locally)
- A local `.env` with required variables (see **Environment**)

This project uses:

- **Postgres** (via Drizzle ORM with `postgres-js`)
- **Redis** for caching
- Strict typed env validation (fails fast if required keys are missing)

---

## Environment

Create a `.env` in the repo root, following the format and content of `.env`

> The app validates these at startup. If any are missing/malformed, it will exit with an error.

---

## Start the Dev Services (Docker)

Start **Postgres** and **Redis** locally:

1. Create or update your `.env` with the required variables used by Docker and the app. You can generate strong passwords with the helper script:

```bash
./gen-pass.sh
```

Example `.env` snippet for local dev:

```
# Drizzle
DATABASE_PASSWORD="password" // Change this to a generated password
DATABASE_URL="postgresql://postgres:password@localhost:5432/neuron" // Change "password" to the same as above

# Redis
REDIS_PASSWORD="password" // Change this to a generated password
REDIS_URL="redis://:password@localhost:6379/0" // Change "password" to the same as above
```

2. Start the containers using the provided scripts:

```bash
pnpm dev:up # starts postgres + redis in the background
```

To stop services:

```bash
pnpm dev:down
```

To flush Redis during development:

```bash
pnpm dev:redis:clear
```

---

## Database Migrations

This repo uses [**Drizzle**](https://orm.drizzle.team/). After Postgres is up, run migrations:

```bash
pnpm db:migrate

# Fallback:
pnpx drizzle-kit migrate
```

Migrations target Postgres and align with the schema under the `src/server/db/schema` module.

---

## Install & Run

```bash
pnpm install
pnpm dev
```

This launches the Next.js app (frontend + tRPC backend) in development mode

## Upgrading transactional shift and coverage delivery

The first deployment of transactional shift and coverage delivery requires a
maintenance cutover. Old email jobs contain only rendered content and recipients.
Their payloads cannot reliably identify the shift or coverage request to validate
after cancellation. Mixing old and new workers also mixes event deduplication
rules.

1. Put traffic into maintenance mode and stop every old application replica and
   worker. Wait for shutdown so an old shift-check handler cannot enqueue more work.
2. Start one new-version instance without public traffic, using the production
   environment with `NEURON_WORKER_MODE=drain-notifications`. With the standalone
   image, run `NEURON_WORKER_MODE=drain-notifications node server.js`. This mode
   registers only the notification and email consumers and skips startup schedules.
3. Keep this instance running until `jobs.process-notification` and `jobs.send-email`
   have no `created`, `retry`, or `active` jobs. Resolve failed jobs before proceeding.
   After a forced old-worker shutdown, wait for active jobs to expire and retry.
4. Stop the drain instance, then start the new deployment with
   `NEURON_WORKER_MODE=normal` (the default). Verify startup, worker registration,
   and a test notification before reopening traffic. Future shift check jobs can
   stay queued because the new handlers accept their existing payloads and validate
   the source state.

Queue state can be inspected without exposing email content.

```sql
SELECT name, state, count(*)
FROM pgboss.job
WHERE name IN ('jobs.process-notification', 'jobs.send-email')
GROUP BY name, state
ORDER BY name, state;
```

For rollback, use the same process to drain with the current version before
starting the previous version. SMTP delivery remains at least once. A worker crash
after SMTP acceptance can cause a duplicate on retry. Cancellation can commit after
the final source check while a message is already being sent.

The pinned pg-boss version uses the local patch in `patches/pg-boss+12.15.0.patch`
to match worker completion and failure acknowledgements to the retry attempt.
Worker registration enables metadata so those acknowledgements include the retry
count. Preserve this behavior when upgrading pg-boss.

---

## Clean Up (Optional)

```bash
docker rm -f neuron-postgres neuron-redis
docker volume prune -f
```

> Removing containers does **not** delete local data unless volumes were created and pruned.
