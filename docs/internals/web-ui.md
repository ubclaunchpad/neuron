# Web UI

## Primitives and raw elements

`src/components/ui/*` exports own their look. Choose `variant` or `size`;
when a reusable appearance is missing, add a generic variant in its owner.
Keep a look used by one feature in that feature's own component.
Layout classes belong on the parent rather than restyling a shared control.
Do not borrow a control's class recipe to imitate the component.

Never style a raw `<button>`, `<input>`, `<select>`, or `<textarea>` to imitate
an existing UI primitive. Raw elements are right when they are a different
control by design: semantic interactive rows, swatches, and custom surfaces
with distinct geometry or behavior. Preserve keyboard and accessible semantics
for those surfaces; visual resemblance alone does not supply control behavior.

## Slot-based composition

Build composed components from small, named slots with clear ownership.
Each slot owns its classes, accepts `className`, spreads remaining props,
merges classes with [cn](../../src/lib/utils.ts), and sets a distinct `data-slot`.
Put `variant` and `size` on the Root and let slots follow that shared contract.
Render [Button](../../src/components/ui/button.tsx) for embedded controls.
Do not rebuild a button's hover, focus, disabled, and icon behavior in a slot.

[Button](../../src/components/ui/button.tsx) and
[Badge](../../src/components/ui/badge.tsx) demonstrate `cva`, `data-slot`,
SVG auto-sizing, and Base UI `render` composition.
Use their public props to select appearance; keep class recipes in the owner.

[PageLayout](../../src/components/page-layout.tsx) and
[Aside](../../src/components/aside.tsx) show how named layout slots compose
feature content without pulling domain state into the shared layout.
Keep the slot API narrow enough that its role remains obvious at the call site.

[Dialog](../../src/components/ui/dialog.tsx) owns dialog structure and behavior.
Use the existing [form components](../../src/components/form) to connect controls
to `react-hook-form` and validation. Follow nearby field error and label patterns
so forms remain consistent for keyboard and assistive-technology users.

## Neuron UI traps

### Base UI, not Radix

Prefer Base UI's `render` prop for composition. Follow each primitive's
`data-open`, `data-closed`, `data-active`, and `data-pressed` attributes.
Do not introduce Radix-style `data-[state=active]` selectors for Base UI controls.
[base-ui-compat.ts](../../src/lib/base-ui-compat.ts) supports legacy `asChild`
callers; new code should use the underlying Base UI API instead of more shims.
Check the owning component before assuming a state attribute or render contract.

### The text scale is not Tailwind's default

In [globals.css](../../src/styles/globals.css), `--text-md` is `1.25rem` (20px),
`--text-lg` is `1.75rem` (28px), and `--text-xl` is `2rem` (32px).
Check the scale before applying `text-lg` or larger sizes to UI chrome.
A familiar utility name does not imply the familiar Tailwind default size.

Register any new custom `--text-*` token with `extendTailwindMerge` in
[utils.ts](../../src/lib/utils.ts). Otherwise merging can confuse font sizes
with text colors and discard the wrong class.

### Shared UI and legacy primitives

New primitives belong in `src/components/ui/*`.
`src/components/primitives/*` is legacy and scheduled for consolidation.
Do not add wrappers there or introduce `unstyled` escape hatches to bypass
ownership. Improve the canonical component's generic API when needed.
Keep consolidation separate from unrelated feature changes.

### Dialogs and confirmations

Use [Dialog](../../src/components/ui/dialog.tsx) for forms and details.
Use [ConfirmDialog](../../src/components/primitives/confirm-dialog.tsx) for
destructive actions and confirmation flows. Do not mix `AlertDialog` and
`ConfirmDialog` in one component.
Avoid new NiceModal wrappers unless imperative global triggering is required.
Keep locally controlled dialogs close to the feature that owns their state.
Distinguish a dialog's actual `title` prop from a native hover tooltip.
For hover help, use `Tooltip` or Button's `tooltip` prop.

## Styles, icons, and React 19 effects

Global CSS belongs only in [globals.css](../../src/styles/globals.css) and
[FullCalendar CSS](../../src/components/fullcalendar/fullcalendar.css).
The former owns semantic tokens, `@layer base` resets, and keyframes;
the latter handles the third-party library's imperative DOM.
Keep resets in `@layer base` so utilities can override them intentionally.

Everywhere else, use static Tailwind classes in the owning component.
Use semantic tokens for colors and surfaces so themes stay coherent.
Write complete class strings in conditional branches rather than interpolating
class fragments. Reserve inline styles for runtime values and CSS variables.
Resolve appearance conflicts at the owner rather than with important modifiers.

Use `lucide-react` for standard UI icons with `size-*` dimensions.
Inside Button and Badge, omit explicit size and let their SVG rules size icons.
Reserve `public/assets/icons/nav/*` for custom navigation glyphs.
Keep icon-only controls labeled and use the shared tooltip behavior.

With React 19, derive state during render and act in event handlers.
Use effects to synchronize with external systems, not to mirror derived state.
Do not introduce new `react-hooks/*` warnings; investigate the ownership or
lifecycle problem instead of adding another suppression.

## Enforcement and legacy debt

[eslint.config.js](../../eslint.config.js) owns the executable guardrails,
including class ownership, import boundaries, and the local syntax rules.
[The legacy allowlist](../../eslint-legacy-ui-allowlist.json) records exact files
per rule and may only shrink, never grow. New and already-clean files are gated
immediately. Remove an exemption when its last violation is fixed; do not move
violations to evade the ratchet. Verification commands live in
[AGENTS.md](../../AGENTS.md#verification-and-prs).

## React Compiler

React Compiler is enabled with `reactCompiler: true` in
[next.config.js](../../next.config.js). It memoizes a component or hook only
when it can prove the code follows React's rules. Unsupported patterns can
skip the whole function without a build error.
[eslint.config.js](../../eslint.config.js) enforces `react-hooks/refs`,
`react-hooks/set-state-in-effect`, `react-hooks/purity`, and
`react-hooks/immutability` as errors so these detected bailouts fail lint.
Derive values during render, reset local state with a key or guarded render-time
adjustment, and use `useSyncExternalStore` for browser snapshots such as media
queries. Effects synchronize external systems rather than mirror derived state.

Let the compiler handle memoization for new code instead of adding redundant
`useMemo` or `useCallback`, or hiding hook-ordering issues behind `"use memo"`.
When a value reaches plain function calls on both sides of a hook call, reorder
the plain uses before the hook, or inline the helper, so the compiler can create
a cache scope. A `use*` helper that calls no hooks compiles as a plain function
and caches nothing; either read the source hook inside it or give it a non-`use`
name.

Lint is not a complete compiler coverage check. Patterns such as `try`/`finally`
or `throw` inside `try` can cause additional bailouts; inspect compiler diagnostics
when changing such code. Keep opt-outs narrow and explain their boundary.
[VirtualizedScrollArea](../../src/components/ui/scroll-area.tsx) uses `"use no memo"`
and an explained `incompatible-library` suppression because TanStack Virtual's
mutable methods must be read on each render. Preserve its measurement, scrolling,
and item rendering behavior when editing this boundary.
