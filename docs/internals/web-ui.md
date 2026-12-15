# Web UI

Shared controls own their appearance; features compose those controls.
The executable policy lives in [eslint.config.js](../../eslint.config.js).

## Ownership

[globals.css](../../src/styles/globals.css) owns theme tokens, base resets,
and shared keyframes. Keep resets in `@layer base` so Tailwind utilities can
intentionally override them without specificity fights.

`src/components/ui/*` owns visual appearance, variants, sizes, focus rings,
icon sizing, and `data-slot` attributes. Select a supported `variant` or `size`.
When a reusable appearance is missing, add a generic variant in its owner.
Do not restyle controls from a feature through `className` or borrowed recipes.

Feature components own layout and domain-specific slot composition.
Layout classes on UI children can arrange width, positioning, flex, and grid.
Use a wrapper when layout requirements would interfere with a control's styles.
A feature-specific visual concept belongs to the feature's own component.
Do not expand the legacy `src/components/primitives/*` directory.

## Tokens and class merging

Use semantic colors and surfaces from
[globals.css](../../src/styles/globals.css), such as background, foreground,
muted, primary, and destructive. Raw palettes and hex literals bypass themes.
A new reusable semantic color belongs in the token definitions first.

Use [cn()](../../src/lib/utils.ts) to combine conditional static classes.
Write full class strings in each branch; avoid interpolated class fragments.
Tailwind discovery and the lint gates need complete class names.

Register every new custom `--text-*` scale entry with `extendTailwindMerge`
in [utils.ts](../../src/lib/utils.ts). Otherwise class merging can confuse
font-size utilities with text colors and discard the wrong class.
Do not use Tailwind `!` to work around a merge or ownership problem.

## Controls and composition

[Button](../../src/components/ui/button.tsx) and
[Badge](../../src/components/ui/badge.tsx) demonstrate `cva`, `data-slot`,
SVG auto-sizing, and Base UI `render` composition.
Render the control instead of importing its `*Variants` recipe.
Use Base UI composition to preserve behavior and accessibility.

[Page layout](../../src/components/page-layout.tsx) and
[Aside](../../src/components/aside.tsx) show slot-based layout composition.
Keep domain content in features while reusing their layout structure.

Use the existing [form components](../../src/components/form) with
`react-hook-form` and `zod`; follow nearby validation and error patterns.
[Dialog](../../src/components/ui/dialog.tsx) owns dialog appearance and behavior.
Custom component `title` props remain valid for dialog and section headings.
For hover help, use `Tooltip` or `Button`'s `tooltip` prop instead of native titles.

Use `lucide-react` for standard UI icons and `size-*` for dimensions.
Inside `Button` and `Badge`, let the component size its SVG children.
Custom navigation glyphs remain in `public/assets/icons/nav/*`.

## Global CSS and inline styles

Only [globals.css](../../src/styles/globals.css) and
[FullCalendar CSS](../../src/components/fullcalendar/fullcalendar.css) own CSS.
FullCalendar needs overrides because the third-party library creates imperative DOM.
All other styling uses static Tailwind classes in the component that owns it.
Keep resets in `@layer base`; unlayered resets outrank layered utilities.

Do not use static `style={{ ... }}` for values classes can express.
Runtime/computed values and CSS custom properties are allowed.
Keep the surrounding static appearance in Tailwind classes.

## Lint gates and migration debt

`@shadcn/lint` checks unknown classes, raw colors, static class construction,
arbitrary values, and UI restyling. Layout and transition arbitrary values
are allowed. UI implementations own their variants; consumer rules are stricter.
The Skeleton contract also permits shape because consumers choose its silhouette.

The local [neuron-ui plugin](../../eslint-plugin-neuron-ui/index.mjs) rejects
native title tooltips, important modifiers, and fully static inline styles.
It also requires reasons for ESLint and TypeScript suppression comments.
Use `-- <reason>` or an explanatory comment immediately above the suppression.

`no-restricted-imports` protects recipes, avatar accent internals, members list
internals, and Temporal runtime boundaries. Exceptions preserve only existing debt.

[The legacy allowlist](../../eslint-legacy-ui-allowlist.json) records exact files
per rule. It may only shrink, never grow. New and already-clean files are gated
immediately. Remove an exemption as soon as its last violation is fixed.
Run the [root verification commands](../../AGENTS.md#verification) before handoff.
