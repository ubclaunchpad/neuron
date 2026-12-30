# Neuron

Neuron helps the BC Brain Wellness Program schedule classes, coordinate volunteers
and track attendance. Administrators, instructors and volunteers use the same web
app with different permissions.

Use Node.js 26 and pnpm. [package.json](package.json) owns versions and scripts.
The app uses Next.js 16 App Router, React 19, Tailwind CSS v4 and `@base-ui/react`.
Forms use React Hook Form and Zod. Data flows through tRPC and Drizzle ORM.

## What matters in Neuron

- **Publishing a class commits its shifts.** Volunteers make plans around them.
  Keep shift IDs and history when a schedule changes. A class can be published
  while its term is hidden. Read the [schedule lifecycle](docs/internals/02_schedule-lifecycle.md)
  before changing either operation.
- **The same meeting appears in several places.** Keep cancelled shifts for
  historical references. Omit them from schedule and coverage lists, close coverage
  and suppress pending reminders. Email the affected people for visible terms.
  Check what each person sees and what queued jobs will do.
- **Keep common views fast.** Check the query count, data sent to the browser and
  rendering cost of a full month or term. A test with one class can hide a query
  per shift or a list that loads every roster.

## Terminology

A **class** is stored as a `course`. A **schedule** describes when that class
meets. A **shift** is one stored meeting with its own attendance and coverage.
Use the [glossary](docs/internals/00_glossary.md) for shared vocabulary.

## Running the app

Follow the [development runbook](docs/operations/development.md) for setup,
services, development data, and worktrees. Update it when any of them change.

Checkouts share one Docker stack and, by default, one database.

- Never run `docker compose down -v`, delete its volumes, or run
  `pnpm db:seed --reset` against the default database unless asked.
- Before starting a branch that changes migrations, background jobs, or emails,
  give it [its own database](docs/operations/development.md#worktrees). Servers
  migrate on startup and run any job queued in their database.
- Stop only servers you started. Other checkouts may be running their own.

## Ways to hurt yourself

1. **Resetting the wrong database.** Integration setup drops the application and
   pg-boss schemas. Verify the target is a dedicated, disposable PostgreSQL database
   ending in `_test`. Never use development or production data. This also applies
   to commands such as `pnpm test:run` that include the integration project.
2. **Stopping another checkout's services.** Keep track of the processes and
   containers you start. Stop only those you own. Avoid killing by name or path.
   Check the Compose project before stopping services.
3. **Confusing a day with an instant.** A Vancouver calendar date can differ from
   the UTC date, and from the date where the viewer is. Read
   [time zones](docs/internals/01_architecture.md#time-zones) before converting
   either. Use local dates for recurrence and instants for whether a shift has
   started. See [date formatting](src/lib/date-format.ts) and
   [Temporal conversions](src/lib/temporal-conversions.ts). Avoid ad hoc `Date`
   arithmetic and formatting.
4. **Crossing the Temporal runtime boundary.** Browser and shared code import
   `{ Temporal } from "@/lib/temporal"`. Only the [wrapper](src/lib/temporal.ts)
   imports the polyfill. Server code uses Node.js 26's global `Temporal`.

## Hit every surface

Trace the change from the person initiating it to everyone affected by it.

- **Entry points.** Check list and detail actions, editors, calendar and dashboard
  where relevant. Follow both individual and bulk operations.
- **Permissions.** Check [role permissions](src/lib/auth/extensions/permissions.ts)
  for each affected role. Use [WithPermission](src/components/utils/with-permission.tsx)
  for visibility and [authorizedProcedure](src/server/api/procedures.ts) for server
  enforcement. Check direct requests, previews and combined actions such as saving
  and publishing a term.
- **Contracts and shared logic.** Follow inputs through form adapters, shared schemas,
  routers and services, then check the returned views. Keep one implementation of
  domain rules for preview, save and background work.
- **State changes.** Cover loading, empty and error states. Keep unsaved input on
  failure. Check retry, cancellation and undo where supported. Explain irreversible
  effects before committing them.
- **Related data.** Invalidate all affected queries after a mutation. Coverage changes
  can affect shifts. The calendar also has a separate [month cache](docs/internals/01_architecture.md#reading-the-schedule).
  Follow the existing refresh helpers instead of reloading the page.
- **Background work.** Check what happens on rollback, duplicate submission and
  delivery after a later edit. See [work after commit](docs/internals/01_architecture.md#work-after-commit).
- **Responsive layouts.** Check the desktop sidebar expanded and collapsed, the mobile
  drawer and the [PageLayoutAside](src/components/page-layout.tsx) slide-over.
  Check focus, overflow and access to primary actions with the aside open and closed.
- **Docs.** Update guidance when a change moves an ownership boundary or changes a
  documented constraint. See [Documentation](#documentation).

## Dev servers and test data

- **Fresh worktree.** Run `pnpm install --frozen-lockfile`. If lifecycle scripts
  were skipped, run `pnpm run postinstall` to apply the [patches](patches).
  Missing patches can surface as unrelated auth errors.
- **Local services.** See [setup](README.md#run-it-locally) and
  [the development stack](docker-compose.dev.yaml). Check existing ports and
  services before running `pnpm dev:up` or `pnpm dev`. Keep temporary processes
  attached to the session and clean up what you started.
- **Integration tests.** Set `TEST_DATABASE_URL` explicitly and verify the connected
  database with `SELECT current_database()` before running `TZ=UTC pnpm test:integration`.
  Different worktrees can resolve to the same [local test database](src/test/test-env.ts).
  Give concurrent runs separate databases. Read [global setup](src/test/global-setup.ts)
  and [reset logic](src/test/test-db.ts) before changing test infrastructure.

## Verifying

Run focused checks as you iterate. Pass a file filter to `pnpm test:unit` or
`pnpm test:integration` to exercise the affected behavior. For UI changes, walk the
flow in the running app and check the resulting state from the other affected views.

Run the [CI checks](.github/workflows/ci.yml) before handing off code. Generate
route types first so lint and TypeScript can resolve the routes in a fresh worktree.

```sh
SKIP_ENV_VALIDATION=1 pnpm exec next typegen
pnpm lint
pnpm typecheck
SKIP_ENV_VALIDATION=1 pnpm exec drizzle-kit check
pnpm format:check
TZ=UTC pnpm test:unit
```

For persistence and job changes, run the integration suite against the
[disposable database](#dev-servers-and-test-data). For production build verification,
run `SKIP_ENV_VALIDATION=1 pnpm build`. Skipping validation supplies no services or
credentials. Report any check you could not complete and why.

## Pull requests

- Open a PR only when explicitly asked. Keep it focused on one problem. Check the
  remote and review the diff against the actual base, especially for stacked branches.
- Use a conventional commit title and follow the [PR template](.github/pull_request_template.md).
  Describe the problem, the change and its tradeoffs, then the verification actually
  performed. Call out migrations, environment changes and rollout concerns when relevant.
- Keep one migration per PR. Apply schema changes to the disposable test database,
  then fold them into the PR's migration and snapshot. Verify a fresh migration run.
  Drizzle skips an already recorded migration. Rebuild disposable test data to
  verify the combined change. Leave migrations from the base branch intact.
- For UI changes, include before and after screenshots. Add a recording when timing
  or interaction matters. Use synthetic data and redact personal information.
  Attach evidence to the PR and keep it out of the source tree.

## Documentation

- Edit the repository instructions in `AGENTS.md`. `CLAUDE.md` is a relative symlink to it.
- Use [internal docs](#internal-docs-by-area) for decisions and their reasons,
  constraints that cross components and mistakes a maintainer could easily make.
  Keep shared definitions in the glossary and local implementation details near the code.
- Link to canonical source. Keep exact lint configuration in [eslint.config.js](eslint.config.js)
  and avoid duplicating field lists, scripts or file catalogs.
- Revise or remove outdated guidance where it lives. Keep examples aligned with the
  implementation. Give new internal guides a numbered filename and link them below.

## Plans and work artifacts

Keep temporary plans, research notes, local data and debugging output outside the
worktree. Keep reproducible examples in the PR’s verification notes. When a
regression needs lasting coverage, add it to the suite that owns the behavior.

## Where code lives

- `src/app` contains routes, layouts and API entry points. Keep route glue small.
- `src/components/ui` owns shared controls. `src/components/form` adapts them for
  forms. Feature folders compose them and own domain-specific interactions.
- `src/models` holds domain types, input schemas and transformations shared across
  boundaries. `src/trpc` owns client and server query plumbing and providers.
- `src/server/api` handles tRPC procedures and routers. `src/server/services` owns
  domain operations and transaction boundaries.
- `src/server/db` contains the schema, queries and migrations. `src/server/jobs`
  and `src/server/emails` handle deferred work and delivery.
- `src/lib` holds shared infrastructure and focused helpers. Check runtime assumptions
  before importing a helper into client code.
- `scripts` contains development tooling. Never import it into the app.
- `src/test` holds unit and integration suites, fixtures and test infrastructure.

### Internal docs by area

Read the matching guide before changing an area. See the [docs index](docs/README.md)
for runbooks.

| Area                                          | Read first                                                                                   |
| --------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Domain terms and ownership                    | [Glossary](docs/internals/00_glossary.md), [Architecture](docs/internals/01_architecture.md) |
| Class publication, later changes and holidays | [Schedule lifecycle](docs/internals/02_schedule-lifecycle.md)                                |
| Components, forms and React Compiler          | [Web UI](docs/internals/03_web-ui.md)                                                        |

## Taste

- Choose the simplest model that fits the real constraint. Keep cleanup scoped.
  Leave unrelated primitive consolidation and feature deduplication to their own changes.
- Shared controls own their appearance. Use variants and slots as described in
  [Web UI](docs/internals/03_web-ui.md). `shadcn/no-restyle` enforces this boundary.
  Imports from the removed `src/components/primitives` directory are banned.
  Use `lucide-react` for standard UI icons.
- [React Compiler](docs/internals/03_web-ui.md#react-compiler) is enabled in
  [next.config.js](next.config.js). Derive state during render, handle actions in
  event handlers and reserve effects for external synchronization. The lint rules for
  refs, effect-driven state, purity and immutability are errors.
  Do not introduce new React Hooks warnings.
- Prefer inferred types over `any`. Keep domain constraints visible in types.
  Comment on non-obvious constraints and invariants. Explain every lint and TypeScript
  suppression with `-- <reason>` or a comment above it.
- The [legacy UI allowlist](eslint-legacy-ui-allowlist.json) and the lint script's
  `--max-warnings` budget may only shrink. Fix violations in the owner. Never move
  code to evade enforcement.
