# Web UI

## Primitives

Controls come from [`src/components/ui`](../../src/components/ui), and those
exports own their look. Pick a `variant` or `size`; do not restyle one with
`className`. If none fits and the look is a generic concept, add a variant in
the owning component; a look used by one feature stays in that feature's own
component. Layout classes (width, flex, margin, position) belong on the parent.
`shadcn/no-restyle` fails lint on violations.

Do not style a raw `<button>`, `<input>`, `<select>`, or `<textarea>` to
imitate a primitive, and do not add `unstyled` escape hatches or recreate the
removed `src/components/primitives` folder. Raw elements are right when the
control is different by design: semantic interactive rows, swatches, or custom
surfaces with distinct geometry or behavior. Preserve keyboard and accessible
semantics on those surfaces.

## Styles

Style with static Tailwind classes in the component that renders the element,
using semantic tokens so themes stay coherent.

- Global CSS belongs only in [globals.css](../../src/styles/globals.css)
  (tokens, `@layer base` resets, keyframes) and
  [fullcalendar.css](../../src/components/fullcalendar/fullcalendar.css)
  (third-party imperative DOM).
- Reserve inline `style={{ ... }}` for runtime values and CSS variables, never
  static values a class covers. Fix appearance conflicts in the owner rather
  than using `!` overrides.
- Use `lucide-react` for standard UI icons; omit explicit sizes inside
  [Button](../../src/components/ui/button.tsx) and `Badge` so their SVG rules
  size icons. Use Lucide for sidebar navigation and preserve brand artwork.
- Inspect canonical typography, tokens, and control states on `/dev/ui` in
  development rather than duplicating measurements in docs or feature wrappers.

[PageLayout](../../src/components/page-layout.tsx) sets the responsive
`--page-gutter`. Apply `px-(--page-gutter)` once at each inset edge, including
header controls and scrollable content. Keep full-width surfaces such as the
calendar grid flush.

## Composition

The schedule item row is the reference.

- [schedule-item-row.tsx](../../src/components/ui/schedule-item-row.tsx)
  exports small, named slots. Slots own their classes, accept `className`,
  spread remaining props, merge classes with [cn](../../src/lib/utils.ts), and
  set a distinct `data-slot`. State and variants live on the root; embedded
  controls render [Button](../../src/components/ui/button.tsx).
- [shift-item.tsx](../../src/components/schedule/shift-item.tsx) composes the
  slots and owns only domain state, permissions, and callbacks.

Build new UI the same way. Compose or extend a shared component instead of
copying its markup and classes; when call sites repeat a pattern or treatment,
promote it into a variant or slot in `src/components/ui`.

## Base UI and overlays

- **Base UI, not Radix**: prefer Base UI's `render` prop (for example,
  `render={<Link href={...} />}`) and `data-open`, `data-closed`,
  `data-active`, and `data-pressed` attributes rather than Radix
  `data-[state=*]` selectors. [base-ui-compat.ts](../../src/lib/base-ui-compat.ts)
  exists only for legacy `asChild` callers; do not add new shims.
- **Forms and dialogs**: wire forms through
  [src/components/form](../../src/components/form) and `Field`/`FieldSet`/`FieldGroup`
  so controls own their spacing, labels, and validation states. Use `Dialog`
  for forms and details and [ConfirmDialog](../../src/components/ui/confirm-dialog.tsx)
  for confirmations (confirm inline inside an open dialog rather than stacking
  a second modal; avoid new `NiceModal` wrappers unless global imperative
  triggering is required). Use `Tooltip`/`SimpleTooltip` instead of native
  `title` tooltips.

## Enforcement

[eslint.config.js](../../eslint.config.js) enforces class ownership, import
boundaries, and local syntax rules.
[eslint-legacy-ui-allowlist.json](../../eslint-legacy-ui-allowlist.json) tracks
legacy exceptions and may only shrink, never grow—fix violations in their
owner rather than moving them to evade the ratchet.

## React Compiler

React Compiler is enabled in [next.config.js](../../next.config.js). It skips
optimizing a component or hook without failing the build when it cannot prove
the code follows React's rules. [eslint.config.js](../../eslint.config.js) makes
detected ref access during render, effect-driven state updates, impure
rendering, and mutation violations errors.

Prefer compiler-managed memoization over manual `useMemo` or `useCallback`.
Derive state during render and act in event handlers; do not introduce new
`react-hooks/*` warnings. Avoid `"use memo"` to work around hook ordering—move
plain uses before the hook or inline the helper so the compiler can form a
cache scope. A `use*` helper that calls no hooks is treated as a plain function
without hook memoization; read its source hook inside the helper or drop the
`use` prefix.

Lint misses some bailouts, including `try`/`finally` and `throw` inside `try`,
and Neuron has no compiler coverage test.
[VirtualizedScrollArea](../../src/components/ui/scroll-area.tsx) intentionally
uses `"use no memo"` with an explained `incompatible-library` suppression
because TanStack Virtual's mutable methods must be read on each render.

## Detail panels

[DetailPanel](../../src/components/ui/detail-panel.tsx) owns the edge surface and
Base UI Dialog composition. It has no backdrop. Desktop is non-modal and keeps
outside presses and focus changes from dismissing the panel. Modality follows
its measured width so configurable panels become modal exactly when full-screen.
The ResizeObserver serves only that geometry decision; Base UI owns keyboard
containment, outside interaction, Escape ordering, inertness and focus recovery.
Existing Sheet consumers keep their overlay and sizing defaults.

[PageLayout](../../src/components/page-layout.tsx) owns page sizing and reflow.
Record navigation and successful mutations still choose application-specific
focus destinations through the panel context and Base UI focus callbacks.
Use the surviving Close control after a mutation that removes its trigger.
After deleting the selected record, both the confirmation and the panel return
to the page heading. Returning a non-tabbable container to Base UI can focus its
first tabbable descendant, which may itself disappear during the refresh.

See the [browser regression procedure](../testing/detail-panels.md).
