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

[ScheduleItemRow](../../src/components/ui/schedule-item-row.tsx),
[DayGroupedList](../../src/components/ui/day-grouped-list.tsx),
[ListStateWrapper](../../src/components/ui/list-state.tsx),
[StatusPage](../../src/components/ui/status-page.tsx), and
[SquareImageInput](../../src/components/ui/square-image-input.tsx) are the
canonical shared composition patterns for interactive accent rows, day-grouped
lists, standalone status screens, and square image uploads. Use
[getEntityAccentColor](../../src/lib/entity-accent.ts) (backed by
`--entity-accent-*` tokens in [globals.css](../../src/styles/globals.css))
for deterministic entity accents rather than raw color arrays.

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

### Typography and density

Use Tailwind's standard typography scale: `text-xs` is 12px, `text-sm` is
14px, `text-base` is 16px, and `text-lg` through `text-3xl` are 18–30px.
UI copy uses a `text-sm` baseline and default controls are `h-9` (36px).
Editable inputs use 16px on mobile to prevent focus zoom, then 14px on desktop.
Editable controls keep invalid borders subdued at rest and strengthen the error
border and ring on focus. Own these states in the controls, not form wrappers.
Montserrat display headings use `font-semibold tracking-tight`; body copy,
labels, and controls use variable Inter. Ordinary field labels use 500 weight;
section legends retain semibold for grouping. The development-only `/dev/ui` catalogue
shows the canonical typography, tokens, and interactive controls together.

Form spacing follows the relationship between elements: a label sits closest
to its description, the label block sits a little further from its control or
error, and fields are spaced furthest apart.
[FieldGroup](../../src/components/ui/field.tsx) owns the gap between fields; use
`spacing="compact"` for repeated date/holiday rows. Nested groups keep the same
default rather than silently changing density. A `FieldSet` whose legend is
label-styled stands in for a single field and uses the field's label rhythm.
`FieldSeparator` has no margin of its own, so the group gap spaces each divider.
Keep the form body in one `FieldGroup` so dividers and neighbouring fields share
this rhythm. An accordion placed directly in a `FieldGroup` drops its trigger
padding, because the group supplies its spacing.

`Field` represents one labelled control and its feedback. Use `FieldSet` with
a legend or accessible name for related controls such as dates, recurrence,
participants, or image actions; use `FieldGroup` for layout. The form body owns
those groups and dividers, while the dialog owns its header and footer. Form
adapters attach labels and refs to the interactive control, including participant
picker buttons, rather than to a surrounding layout element.
Inputs that sit inline beside a label or button use `Input controlSize="sm"`.
[DialogContent](../../src/components/ui/dialog.tsx) owns 24px between the header,
body, and footer, with 16px panel/footer padding. Use `asChild` when a form owns
those children so that an extra wrapper does not bypass the layout. Page-level
cards use 32px between sections.

[AuthForm](<../../src/app/(public)/auth/auth-form.tsx>) owns the auth page rhythm:
8px within fields, 24px between fields and feedback, 32px before the primary
action, and 24px on each side of the shared `Separator` before the footer.
Keep secondary navigation outside the form rather than adding nested spacing wrappers.
The [auth layout](<../../src/app/(public)/auth/layout.tsx>) preserves the legacy
wordmark typography independently of the shared UI type scale.

### Shared UI and legacy primitives

New primitives belong in `src/components/ui/*`.
`src/components/primitives/*` has been removed and imports from it are banned.
Do not add wrappers there or introduce `unstyled` escape hatches to bypass
ownership. Improve the canonical component's generic API when needed.
Keep consolidation separate from unrelated feature changes.

### Dialogs and confirmations

Use [Dialog](../../src/components/ui/dialog.tsx) for forms and details.
Use [ConfirmDialog](../../src/components/ui/confirm-dialog.tsx) for
destructive actions and confirmation flows; inside a dialog, confirm inline
rather than stacking a second modal.
Do not mix `AlertDialog` and `ConfirmDialog` in one component.
Avoid new NiceModal wrappers unless imperative global triggering is required.
Keep locally controlled dialogs close to the feature that owns their state.
Distinguish a dialog's actual `title` prop from a native hover tooltip.
For hover help, compose `SimpleTooltip` or `Tooltip` around the control.
Button owns pending action feedback; render loading skeletons in the feature.
Compose links with `render={<Link href={...} />}`; label icon-only controls explicitly.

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

React Compiler is enabled in [next.config.js](../../next.config.js). It can skip
an entire component or hook without failing the build when it cannot establish
that the code follows React's rules. [eslint.config.js](../../eslint.config.js)
makes detected ref access during render, effect-driven state updates, impure
rendering, and mutation violations errors.

Prefer compiler-managed memoization over adding `useMemo` or `useCallback`.
Avoid using `"use memo"` to work around hook ordering: when plain function calls
consume a value before and after a hook, move the plain uses before the hook or
inline the helper so the compiler can form a cache scope.

A helper named `use*` that calls no hooks is treated as a plain function, without
hook memoization. Read its source hook inside the helper, or drop the `use`
prefix.

Lint does not detect every bailout, including some `try`/`finally` and
`throw`-inside-`try` patterns. Neuron has no compiler coverage test, so a passing
lint run does not mean every function was optimized.

[VirtualizedScrollArea](../../src/components/ui/scroll-area.tsx) intentionally
uses `"use no memo"` and an explained `incompatible-library` suppression.
TanStack Virtual's mutable methods must be read on each render; preserve that
boundary when changing its measurement, scrolling, or item rendering.
