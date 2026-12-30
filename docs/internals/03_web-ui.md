# Web UI

## Primitives

Controls come from [`src/components/ui`](../../src/components/ui), and those
exports own their look. Pick a `variant` or `size`. Add a variant to the owner
when several features need the same treatment. Keep a feature-specific look
in that feature's own component. Layout classes for width, flex, margin and
position belong on the parent. Keep visual overrides out of `className`.
`shadcn/no-restyle` fails lint on violations.

Do not style a raw `<button>`, `<input>`, `<select>`, or `<textarea>` to
imitate a primitive, and do not add `unstyled` escape hatches or recreate the
removed `src/components/primitives` folder. Raw elements are right when the
control needs distinct geometry or behavior, as with interactive rows,
swatches and custom surfaces. Preserve keyboard and accessible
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
- Use `lucide-react` for standard UI icons. Omit explicit sizes inside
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
  set a distinct `data-slot`. State and variants live on the root. Embedded
  controls render [Button](../../src/components/ui/button.tsx).
- [shift-item.tsx](../../src/components/schedule/shift-item.tsx) composes the
  slots and owns only domain state, permissions, and callbacks.

Prefer composition through named child slots over props that accept entire UI
sections such as `controls`, `heading`, or `summary`. Let callers express order
and optional content in JSX. Keep state and behavior in the owning component.

Build new UI the same way. Compose or extend a shared component instead of
copying its markup and classes. When call sites repeat a pattern or treatment,
promote it into a variant or slot in `src/components/ui`.

## Base UI and overlays

Use Base UI's `render` prop to compose a trigger with a link or another control.
Style states through `data-open`, `data-closed`, `data-active` and `data-pressed`.
[base-ui-compat.ts](../../src/lib/base-ui-compat.ts) supports legacy `asChild`
callers. Avoid new compatibility shims and Radix state selectors.

Wire forms through [form adapters](../../src/components/form) and `Field`,
`FieldSet` and `FieldGroup` so controls own their spacing, labels and validation
states. Use `Tooltip` or `SimpleTooltip` for help in place of native `title` tooltips.

Use `Dialog` for forms and details and [ConfirmDialog](../../src/components/ui/confirm-dialog.tsx)
for confirmations. Prefer inline confirmation inside an open dialog. Reserve
`NiceModal` wrappers for actions that need a shared imperative trigger.
Let Base UI manage focus containment, dismissal and restoration. Keep navigation
mounted while detail content loads or changes. Key only record-specific content.

## Editing and review

The [class editor](../../src/components/classes/edit/class-edit-view.tsx) keeps the
form's initial values and the server revision together. A background refetch can
bring back newer data while someone is editing. Using that revision with the old
form would let the save overwrite changes the editor never saw.
When switching classes or terms in a mounted editor, fetch the selected record even if it
was just cached. A refetch on mount alone misses a change of ID.

The [term form](../../src/components/classes/list/content/term-form/schema.ts) stays open
after unpublishing. It can adopt a newer revision when only visibility changed. If another
admin changed an editable field, keep the original revision so the server detects the conflict.

Match [schedule changes](../../src/components/classes/edit/schedule-changes.ts)
by saved ID after parsing the form values. Removing Monday moves Wednesday to
a different array index. Converting an interval from `"1"` to `1` also changes its
form representation. Neither change should edit Wednesday's schedule.

A published schedule shows the fields that decide its days but locks them, and keeps the rest
editable. The edit and cancel dialogs share
[one field](../../src/components/classes/edit/shifts-after-field.tsx) for which shifts a change
applies to. Empty means all that are left, and a line below names the first shift affected. The list
keeps showing each schedule as saved, with an unsaved time change or cancellation on its own line
and an Undo. Dialogs get the next shift and the upcoming dates, never the shifts themselves.
The server works out who a save affects and the editor confirms it once.

The class and term editors share [shift review](../../src/components/classes/review-shifts.tsx).
Show the server's local dates, times and consequences. Returning to the form or
failing a review keeps the input. A retry asks for a fresh preview. See
[review and commit](./01_architecture.md#review-and-commit) for what the server
checks and [reading the schedule](./01_architecture.md#reading-the-schedule)
for which views need refreshing.

## Dates and time zones

Show an instant in the viewer's [display zone](./01_architecture.md#time-zones) with
[useDisplayTimeZone](../../src/providers/client-time-zone-provider.tsx). The
[formatters](../../src/lib/date-format.ts) require a `timeZone` for an instant and refuse one for
a `PlainDate`, which is already a local day. Pass the zone to `Temporal.Now` too.
Leaving it out reads the server's zone while rendering there and the browser's afterwards.

The server can't see the browser's zone, so the
[provider](../../src/providers/time-zone-provider.tsx) remembers it in a cookie and hydrates with
that value. A first visit renders in the scheduling zone and corrects itself after hydration.
A browser too old to know the saved zone falls back to its own and records that in a second cookie,
so later visits hydrate with the fallback.

Name the zone where a time could be misread:

- The class editor, schedule form, shift review, availability and email always name it. A review
  that mixes zones names one on each meeting.
- The calendar's day and week views always show its abbreviation above the time axis. The month
  view names no zone.
- Away from the scheduling zone, event rows and the dashboard's check-in tile show the display
  zone's abbreviation, such as GMT+9, with
  [TimeZoneAbbreviation](../../src/components/ui/time-zone-abbreviation.tsx). Screen readers hear
  its name instead. In [ScheduleItemRowTime](../../src/components/ui/schedule-item-row.tsx) it
  takes its own line under the duration, or follows the time when the row is too narrow to stack.
  Most people are in Vancouver and don't need the label.
- Class cards and details name a schedule's zone when it isn't the viewer's, with
  `classTimeZoneSuffix`. Shift details add the class's own time in that case.
- Pick zones with [TimeZoneCombobox](../../src/components/time-zone-combobox.tsx), shared by
  settings and the schedule form. A UTC offset finds the cities at it today. Only an offset
  without a city, such as UTC−12, is offered as a zone itself, because a fixed offset ignores
  clock changes.

Compare zones with `isSameTimeZone`, because browsers can report an older name for one.
Take names from [time-zone.ts](../../src/lib/time-zone.ts). Those in `Intl` vary by runtime and
break hydration.

## Enforcement

[eslint.config.js](../../eslint.config.js) enforces class ownership, import
boundaries, and local syntax rules.
[eslint-legacy-ui-allowlist.json](../../eslint-legacy-ui-allowlist.json) tracks
legacy exceptions and may only shrink. Fix violations in their owner. Moving
code to escape an allowlist check leaves the same problem elsewhere.

## React Compiler

React Compiler is enabled in [next.config.js](../../next.config.js). It skips
optimizing a component or hook without failing the build when it cannot prove
the code follows React's rules. [eslint.config.js](../../eslint.config.js) makes
detected ref access during render, effect-driven state updates, impure
rendering, and mutation violations errors.

Prefer compiler-managed memoization over manual `useMemo` or `useCallback`.
Derive state during render and act in event handlers. Avoid new
`react-hooks/*` warnings. Avoid `"use memo"` to work around hook ordering. Move
plain uses before the hook or inline the helper so the compiler can form a
cache scope. A `use*` helper that calls no hooks is treated as a plain function
without hook memoization. Read its source hook inside the helper or drop the
`use` prefix.

React Hook Form changes its `errors` object in place, so memoized code that
depends on `errors` can keep showing an error that has been fixed. Read form
state where it is used, in one of these ways:

- The [form adapters](../../src/components/form) show a field's own error. Inside
  a `Controller`, use its `fieldState`.
- [useFieldErrors](../../src/components/form/use-field-errors.ts) looks up errors
  shown anywhere else, such as one message for several fields.
- Use `useFormState` for flags like `isSubmitted` in components that get the
  form from context or only receive `control`. The `form` object never changes,
  so nothing re-renders when its `formState` does.

The component that calls `useForm` can read a form-level `errors.root` directly.
Keep `errors` out of props, context and callbacks. Unit tests don't run React
Compiler, so check error changes in the app.

Lint misses some bailouts, including `try`/`finally` and `throw` inside `try`,
and Neuron has no compiler coverage test.
[VirtualizedScrollArea](../../src/components/ui/scroll-area.tsx) intentionally
uses `"use no memo"` with an explained `incompatible-library` suppression
because TanStack Virtual's mutable methods must be read on each render.
