# Development

## First checkout

Install:

- [Node.js 26](https://nodejs.org/en/download)
- [pnpm 10](https://pnpm.io/installation); it switches itself to the version
  pinned in [package.json](../../package.json)
- [Docker](https://docs.docker.com/get-started/get-docker/), running

From the repository root:

```sh
pnpm install
cp .env.example .env
pnpm dev:up
pnpm db:seed
pnpm dev
```

Open <http://localhost:3000> and log in with a
[seeded account](#development-data). The defaults in
[.env.example](../../.env.example) work as they are and are for local use only.

### Upgrade an older setup

- Compare your `.env` with `.env.example`. `FILES_BASE_URL` now needs `http://`
  in front. [src/env.js](../../src/env.js) names missing or malformed values at
  startup.
- To use the local inbox, copy the `SMTP_*` and `MAIL_FROM` values from
  `.env.example`. Until then the app keeps sending email through your old
  settings.
- Stop the old containers once before running `pnpm dev:up`. Find their project
  in `docker compose ls -a`; it is named after your checkout folder:

  ```sh
  docker compose -p <project> -f docker-compose.dev.yaml --profile "*" down --remove-orphans
  ```

  If the project is not `neuron`, the new stack starts empty. Your old data
  stays in the old project's volumes.

- Redis is no longer used. After stopping the old containers, delete its data
  with `docker volume rm <project>_redisdata`.

### Development data

`pnpm db:seed` fills an empty database with invented people, classes, and
shifts. Every account uses the password `password123`:

| Account                   | Use it for                                                                               |
| ------------------------- | ---------------------------------------------------------------------------------------- |
| `admin@neuron.local`      | Attendance alerts, pending verifications, unpublished classes, and all coverage requests |
| `instructor@neuron.local` | A teaching schedule                                                                      |
| `volunteer@neuron.local`  | Checking in, claiming shifts, and a coverage request in every state                      |

Dates are relative to when you seed. Except around midnight, a class is in
progress with check-in open for about 15 minutes, so seed again when you need
today's data to be current:

```sh
pnpm db:seed --reset
```

Stop `pnpm dev` first, because its background jobs could act on half-finished
data. `--reset` deletes every row in the database. Uploaded photos and queued
background jobs stay. The command refuses to run unless the database, storage,
and app URLs all point at your machine, but it cannot tell when one of them is a
tunnel to somewhere else.

The repository is public. When you extend the
[data](../../scripts/seed/data.ts), keep the people and text invented, and use
only photos with no identifiable people that we may redistribute.

### Create an admin without seeding

To start from an empty database instead, promote the first admin by hand. New
accounts are unverified volunteers, and only an admin can approve them.

1. Sign up at <http://localhost:3000/auth/signup>.
2. Put your email in this command and run it:

   ```sh
   docker compose -f docker-compose.dev.yaml exec -T postgres psql -U postgres neuron <<'SQL'
   WITH admin AS (
     UPDATE "user" SET role = 'admin', status = 'active', email_verified = true
     WHERE email = lower('you@example.com')
     RETURNING id
   )
   DELETE FROM volunteer USING admin WHERE volunteer.user_id = admin.id;
   SQL
   ```

3. Log in.

`DELETE 1` means it worked. `DELETE 0` means no volunteer has that email, or
they are already an admin. The volunteer profile is removed because admins must
not have one.

Create other accounts through the app: invite them from Member Management, or
sign up, follow the link in the local inbox, and approve them as the admin.

## Local services

`pnpm dev:up` starts [docker-compose.dev.yaml](../../docker-compose.dev.yaml)
and returns once the services are ready. `pnpm dev:down` stops it and keeps the
data. Services only accept connections from your machine.

| Service  | Purpose             | Address                                            |
| -------- | ------------------- | -------------------------------------------------- |
| Postgres | Database, job queue | `localhost:5432`                                   |
| MinIO    | Uploaded images     | <http://localhost:9001>, login from `MINIO_ROOT_*` |
| Mailpit  | Catches all email   | <http://localhost:8025>                            |

To delete all local data and start again:

```sh
docker compose -f docker-compose.dev.yaml --profile "*" down -v
```

Postgres sets its password when its volume is first created. Changing
`DATABASE_PASSWORD` later does not change it, so either keep the old value or
delete the data.

### Error tracking

Bugsink is optional and does not start with the others. To collect errors:

1. Run
   `docker compose --env-file .env -f docker-compose.dev.yaml --profile bugsink up -d --wait`.
   Older `.env` files have a blank `BUGSINK_SECRET_KEY`; copy it from
   `.env.example` first.
2. Log in at <http://localhost:8000> with `admin@example.com` / `admin`. Volumes
   created before this login existed keep their old one.
3. Create a project, set `SENTRY_DSN` to its DSN, and restart the app.

## Email templates

```sh
pnpm dev:email
```

This previews the templates in `src/server/emails/templates` at
<http://localhost:3002>, and open pages update as you edit. It runs from its own
[docker-compose.email.yaml](../../docker-compose.email.yaml) and does not need
`pnpm dev:up`; only the logo needs the app running. Use Mailpit instead to see
the emails the app actually sends.

Press Ctrl+C to stop it. Starting it in another checkout replaces the one that
is running. After changing dependencies, restart it.

`react-email` and `@react-email/ui` are pinned because they must be the same
version. Upgrade them together.

## Database changes

The server applies pending migrations when it starts, so `pnpm dev` is enough
after pulling.

After editing `src/server/db/schema`, run `pnpm db:generate`, review the SQL,
commit it, and restart the server. Avoid `pnpm db:push`: it changes tables
without recording a migration, so the next startup fails trying to apply it.

`pnpm db:studio` opens a database browser.

## Time zone data

Node's copy of the time zone rules decides every class time. Check its version with:

```sh
node -p process.versions.tz
```

It needs 2026b or later, when Vancouver stopped changing its clocks. Development, CI and the
[production image](../../Dockerfile) all use Node.js 26, and the rules update with each Node
release. When a relevant rule changes, upgrade Node locally, then rebuild and redeploy the image
without a cached base layer. A [unit test](../../src/test/unit/server-temporal.test.ts) fails on
data that is too old.

PostgreSQL's copy can be older without affecting the app, which never converts to a named zone in
SQL. Queries you run by hand are the exception.

After a rule change, look for upcoming shifts published under the old one:

```sh
pnpm db:check-shift-times
```

It reads `DATABASE_URL` from the environment, then `.env`, and only reads. See
[when time zone rules change](../internals/02_schedule-lifecycle.md#when-time-zone-rules-change)
before correcting anything.

## Checks and tests

[AGENTS.md](../../AGENTS.md#verification-and-prs) lists the checks CI requires.

Integration tests erase their database on every run. They use `neuron_test`,
separate from your development data. Create it once, then run them:

```sh
pnpm test:db:create
pnpm test:integration
```

[test-env.ts](../../src/test/test-env.ts) documents how to point them at another
database. Every worktree shares `neuron_test`, so run one suite at a time.

## Worktrees

All checkouts share one set of containers. In a new worktree, copy `.env` from
your main checkout, run `pnpm install`, and start the app.

To run a second server alongside the first, change the port in that worktree's
`.env`, because auth rejects requests from any other origin:

```sh
NEURON_BASE_URL="http://localhost:3001"
BETTER_AUTH_URL="http://localhost:3001"
```

Then start it with `PORT=3001 pnpm dev`. `PORT` has no effect inside `.env`. Use
a separate browser profile for it: browsers share cookies across ports, so
logging in to one server logs you out of the other.

Give the branch its own database if it adds a migration or changes background
jobs or emails. A migration would otherwise land in the database your other
checkouts use, and servers sharing a database pick up each other's jobs, running
them with their own code:

```sh
docker compose -f docker-compose.dev.yaml exec -T postgres createdb -U postgres neuron_my_branch
```

Set the database name at the end of `DATABASE_URL` to match. The new database is
empty, so run `pnpm db:seed`.
