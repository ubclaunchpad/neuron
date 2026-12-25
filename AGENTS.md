# Neuron

Neuron is a scheduling application built with Next.js 16 App Router and React 19.
Use pnpm and Node.js 26; [package.json](package.json) owns versions and scripts.
Tailwind CSS v4 supplies styling, and `@base-ui/react` supplies control behavior.
Forms use `react-hook-form` + `zod`; data flows through tRPC and Drizzle ORM.
Standard UI icons come from `lucide-react`.

## Where code lives

- `src/app`: routes, layouts, and API entry points; keep route glue small.
- `src/components/ui`: canonical shared controls (the shadow
  `src/components/primitives` folder is removed and its imports are banned); `form`: form adapters;
  feature folders:
  domain UI and composition.
- `src/server/api`: tRPC procedures and routers; `services`: domain operations.
- `src/server/db`: schema, queries, and migrations; `jobs` and `emails`:
  background work and message delivery.
- `src/models`: domain types and transformations shared across boundaries.
- `scripts`: development tooling, never imported by the app.
- `src/trpc`: client/server query plumbing and provider integration.
- `src/lib`: shared infrastructure and focused helpers; check runtime assumptions
  before importing one into client code.

Internal docs by area: [Web UI](docs/internals/web-ui.md).
[docs/README.md](docs/README.md) indexes everything else.
This map describes ownership; follow source imports for specific implementations.

## Running the app

Follow the [development runbook](docs/operations/development.md) for setup,
services, development data, and worktrees; update it when any of them change.

Every checkout shares one Docker stack and, by default, one database:

- Never run `docker compose down -v`, delete its volumes, or run
  `pnpm db:seed --reset` against the default database unless asked.
- Before starting a branch that changes migrations, background jobs, or emails,
  give it [its own database](docs/operations/development.md#worktrees). Servers
  migrate on startup and run any job queued in their database.
- Stop only servers you started. Other checkouts may be running their own.

## Ways to hurt yourself

Integration tests reset `TEST_DATABASE_URL`. Never run `pnpm test:integration`
against a development database. Read [test setup](src/test/global-setup.ts) and
[database reset logic](src/test/test-db.ts) before changing test infrastructure.
Use a dedicated disposable test database.

Fresh checkouts and worktrees need postinstall to apply `patch-package` patches
from [patches/](patches). If dependency installation skipped lifecycle scripts,
run `pnpm run postinstall`; missing patches can surface as unrelated auth errors.
Generate Next route types before lint or typecheck in a fresh checkout:
`SKIP_ENV_VALIDATION=1 pnpm exec next typegen`.

Browser/shared code imports `{ Temporal } from "@/lib/temporal"`.
Server code uses Node.js 26's global `Temporal`.
The [browser wrapper](src/lib/temporal.ts) owns the polyfill import;
importing it directly elsewhere breaks the runtime boundary.

Never add files to [the legacy UI allowlist](eslint-legacy-ui-allowlist.json)
or raise the lint script's `--max-warnings` budget. Both may only shrink.
Fix debt in its owner; moving a violation to evade enforcement is not a fix.

## Hit every surface

Permissions need both UI and server enforcement. Use
[WithPermission](src/components/utils/with-permission.tsx) for UI visibility and
[authorizedProcedure](src/server/api/procedures.ts) for server authorization.
The server stays authoritative; a hidden action does not protect its endpoint.

Layout changes need checks in the desktop sidebar, collapsed sidebar, mobile
drawer, and [PageLayoutAside](src/components/page-layout.tsx) slide-over.
Check overflow, focus, and access to primary actions at each size.
Do not assume a layout that works with the aside open works when it closes.

Handle loading, empty, error, and reverse actions as part of the same change.
After mutations, invalidate every affected tRPC query, including related views:
a coverage change can affect both coverage and shifts.
Follow nearby mutation flows rather than relying on a page reload.

Use Temporal with [date-format.ts](src/lib/date-format.ts) and
[temporal-conversions.ts](src/lib/temporal-conversions.ts) for timezones.
Avoid ad-hoc `Date` arithmetic or formatting; preserve the distinction between
calendar dates, local wall time, and instants.

## Verification and PRs

Run the CI checks before handing off code:

```sh
SKIP_ENV_VALIDATION=1 pnpm exec next typegen
pnpm lint
pnpm typecheck
SKIP_ENV_VALIDATION=1 pnpm exec drizzle-kit check
pnpm format:check
TZ=UTC pnpm test:unit
```

For production build verification, run `SKIP_ENV_VALIDATION=1 pnpm build`.
Skipping environment validation does not provide services or credentials.
Run focused tests while iterating, then verify the complete required checks.
Report any verification limitation explicitly.

Never open a PR unless asked. Use conventional commit titles and the
Problem / Change / Verification structure in
[the PR template](.github/pull_request_template.md).
Explain behavior and meaningful tradeoffs; include the checks actually run.
Review the diff against the real base, especially for stacked branches.

## Taste

- React Compiler is enabled in `next.config.js`; its refs, effect-state, purity,
  and immutability `react-hooks/*` rules are errors. Follow the
  [React Compiler guidance](docs/internals/web-ui.md#react-compiler).
- Fight accidental complexity. Choose the smallest model that makes behavior
  unsurprising; do not build abstractions for hypothetical future requirements.
- `src/components/ui/*` exports own their look; `shadcn/no-restyle` enforces this.
  See [Web UI](docs/internals/web-ui.md) for composition and ownership decisions.
- Derive state in render and act in event handlers. Do not introduce new
  `react-hooks/set-state-in-effect`, `refs`, `purity`, or `immutability` warnings.
- Prefer inferred types over `any`; keep domain constraints visible in types.
- Comment on non-obvious constraints and invariants. Always explain lint and
  TypeScript suppressions with `-- <reason>` or an explanatory comment above.
- Keep cleanup scoped. Primitive consolidation and feature deduplication belong
  in their planned phases rather than incidental enforcement changes.

## Documentation

Link to canonical source instead of copying implementation into docs.
Document ownership, judgment, and traps; avoid exhaustive file catalogs that drift.
Let [eslint.config.js](eslint.config.js) own the exact rule configuration.
Update policy when its boundary changes, and keep examples aligned with source.
