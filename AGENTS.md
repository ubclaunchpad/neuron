# Neuron

Neuron is a scheduling application built with Next.js 16 App Router and React 19.
Use pnpm and Node.js 26; package versions and commands live in [package.json](package.json).
Keep changes focused and preserve feature behavior during design-system work.

## Stack

- Tailwind CSS v4 provides styling and semantic theme tokens.
- `@base-ui/react` provides accessible control behavior.
- `react-hook-form` and `zod` handle form state and validation.
- tRPC connects typed clients to server procedures.
- Drizzle ORM owns database access and schema definitions.
- `lucide-react` supplies standard UI icons.
- Browser/shared code imports Temporal from `@/lib/temporal`.
- Server code uses Node.js 26's global `Temporal`.
- Never import `temporal-polyfill` directly outside its browser wrapper.

## Verification

Run these checks before handing off code:

```sh
SKIP_ENV_VALIDATION=1 pnpm exec next typegen
pnpm lint
pnpm typecheck
pnpm format:check
TZ=UTC pnpm test:unit
```

Route type generation must precede lint and typecheck in a fresh checkout.
Use `SKIP_ENV_VALIDATION=1 pnpm build` to verify production compilation.
Environment validation bypass does not supply external services or credentials.
Integration tests require the dedicated test database described by the test setup.
Do not run database-resetting tests against a development database.
Keep new lint rules at error severity or off; warnings do not establish a gate.
Existing warning debt has a bounded budget in the lint script.

## UI boundaries

Read [Web UI](docs/internals/web-ui.md) before changing shared controls.

- `src/components/ui/*` exports own their look.
- Choose `variant` or `size`; add a generic variant when needed.
- `shadcn/no-restyle` enforces ownership at consumer call sites.
- Do not borrow `*Variants` recipes to imitate a UI component.
- Compose the real component, including Base UI's `render` prop where appropriate.
- Feature components own domain composition and layout.
- New primitives belong in `src/components/ui/*`.
- Do not expand `src/components/primitives/*`.
- Keep accessibility behavior in the shared control rather than duplicating it.

## Styling

- Colors come from semantic tokens in [globals.css](src/styles/globals.css).
- `shadcn/no-raw-colors` rejects raw palettes and color literals.
- Use static, complete Tailwind class strings, including conditional branches.
- Do not assemble class names from interpolated fragments.
- No Tailwind `!` overrides: `neuron-ui/no-important-tailwind` enforces this.
- No native `title=` tooltips: use `Tooltip` or `Button`'s `tooltip` prop.
- `neuron-ui/no-native-title-tooltip` allows actual custom title props.
- No static `style={{ ... }}`: `neuron-ui/no-static-inline-style` enforces this.
- Runtime values and CSS custom properties can use inline styles.
- Standard UI icons come from `lucide-react`.
- Use `size-*` rather than paired `h-* w-*` icon dimensions.
- Omit explicit icon size inside `Button` and `Badge`; their SVGs auto-size.
- Reserve `public/assets/icons/nav/*` for custom navigation glyphs.

## Engineering

- Follow nearby types, data access patterns, and error handling conventions.
- Keep shared code safe for its browser or server runtime.
- Prefer deterministic checks for syntax and architectural constraints.
- Test meaningful behavior and failure cases when changing enforcement rules.
- Every suppression needs a reason, using `-- <reason>` or a comment above it.
- `neuron-ui/require-suppression-reason` checks ESLint and TypeScript suppressions.
- Never add files to [the legacy allowlist](eslint-legacy-ui-allowlist.json).
- The allowlist may only shrink as existing violations are removed.
- Do not move violations into another file to evade the ratchet.
- Keep Phase 2 primitive consolidation and Phase 3 feature cleanup separate.

## Documentation

Link to canonical source instead of copying implementation into documentation.
Do not maintain file catalogs that drift as the application changes.
Explain ownership, constraints, and verification in concise prose.
Update the relevant policy when changing an enforcement boundary.
