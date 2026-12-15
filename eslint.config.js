import shadcn from "@shadcn/lint";
import neuronUi from "./eslint-plugin-neuron-ui/index.mjs";
import legacyData from "./eslint-legacy-ui-allowlist.json" with { type: "json" };
import nextVitals from "eslint-config-next/core-web-vitals";
import tseslint from "typescript-eslint";
// @ts-ignore -- no types for this plugin
import drizzle from "eslint-plugin-drizzle";

/** @type {Record<string, string[]>} */
const legacy = legacyData;
const frontend = [
  "src/{app,components,hooks,providers,lib,utils}/**/*.{ts,tsx}",
];
const ui = "src/components/ui/**";
/** @type {import("eslint").Linter.RulesRecord} */
const gates = {
  "shadcn/no-unknown-classes": "error",
  "shadcn/no-raw-colors": "error",
  "shadcn/require-static-classes": "error",
  "shadcn/no-arbitrary-values": ["error", { allow: ["layout", "transition"] }],
  "shadcn/no-restyle": [
    "error",
    {
      allow: ["layout"],
      contracts: [{ pattern: "^Skeleton$", allow: ["layout", "shape"] }],
    },
  ],
  "neuron-ui/no-native-title-tooltip": "error",
  "neuron-ui/no-important-tailwind": "error",
  "neuron-ui/no-static-inline-style": "error",
};
const variants = [
  "buttonVariants",
  "badgeVariants",
  "toggleVariants",
  "itemVariants",
  "alertVariants",
  "cardVariants",
  "tabsListVariants",
];
const recipeMessage =
  "Render the @/components/ui/* component (or pass render={<Button ... />}) instead of borrowing its class recipe.";
/** @param {string} file @returns {import("eslint").Linter.RuleEntry} */
function importRestrictions(file) {
  return [
    "error",
    {
      paths: [
        ...(file === "src/lib/temporal.ts"
          ? []
          : [
              {
                name: "temporal-polyfill",
                message:
                  "Import { Temporal } from '@/lib/temporal' instead of importing 'temporal-polyfill' directly.",
              },
            ]),
      ],
      patterns: [
        {
          group: [
            "@/components/primitives/*",
            "**/components/primitives/*",
            ...(file.startsWith("src/components/")
              ? [
                  (file.split("/").length > 3
                    ? "../".repeat(file.split("/").length - 3)
                    : "./") + "primitives/*",
                ]
              : []),
          ],
          message:
            "Shared primitives belong in @/components/ui/*; components/primitives is removed.",
        },
        ...(file.startsWith("src/components/ui/") ||
        legacy["imports/variants"]?.includes(file)
          ? []
          : [
              {
                group: ["**/components/ui/*", "../ui/*", "./ui/*"],
                importNames: variants,
                message: recipeMessage,
              },
            ]),
        ...(file === "src/components/ui/avatar.tsx" ||
        legacy["imports/backgroundColors"]?.includes(file)
          ? []
          : [
              {
                group: [
                  "@/components/ui/avatar",
                  "**/components/ui/avatar",
                  "../ui/avatar",
                  "./ui/avatar",
                ],
                importNames: ["backgroundColors"],
                message:
                  "Use Avatar or a semantic accent helper instead of borrowing backgroundColors.",
              },
            ]),
        ...(file.startsWith("src/components/members/") ||
        legacy["imports/members-list"]?.includes(file)
          ? []
          : [
              {
                group: [
                  "@/components/members/list",
                  "**/components/members/list",
                  "../members/list",
                  "./members/list",
                ],
                message:
                  "Keep members list internals inside the members feature; promote shared states into components/ui.",
              },
            ]),
      ],
    },
  ];
}

export default tseslint.config(
  {
    ignores: ["coverage/**"],
  },
  ...nextVitals,
  {
    files: ["**/*.ts", "**/*.tsx"],
    plugins: {
      drizzle,
    },
    extends: [
      ...tseslint.configs.recommended,
      ...tseslint.configs.recommendedTypeChecked,
      ...tseslint.configs.stylisticTypeChecked,
    ],
    rules: {
      "@typescript-eslint/array-type": "off",
      "@typescript-eslint/no-explicit-any": "off",
      "@typescript-eslint/no-unsafe-assignment": "off",
      "@typescript-eslint/consistent-type-definitions": "off",
      "@typescript-eslint/consistent-type-imports": [
        "error",
        { prefer: "type-imports", fixStyle: "inline-type-imports" },
      ],
      // TODO: Re-enable this rule after MVP is complete
      "@typescript-eslint/no-unused-vars": "off",
      // [
      //   "warn",
      //   { argsIgnorePattern: "^_" },
      // ],
      "@typescript-eslint/require-await": "off",
      "@typescript-eslint/no-misused-promises": [
        "error",
        { checksVoidReturn: { attributes: false } },
      ],
      "drizzle/enforce-delete-with-where": [
        "error",
        { drizzleObjectName: ["db", "tx"] },
      ],
      "drizzle/enforce-update-with-where": [
        "error",
        { drizzleObjectName: ["db", "tx"] },
      ],

      // TODO(ci-ratchet): Pre-existing lint debt and new React 19 Compiler rules
      // temporarily downgraded to "warn" so CI can enforce zero-error full-repo
      // linting immediately. Promote rules back to "error" as warnings are fixed.
      "react-hooks/refs": "warn",
      "react-hooks/set-state-in-effect": "warn",
      "react-hooks/purity": "warn",
      "react-hooks/immutability": "warn",
      "@typescript-eslint/no-empty-function": "off",
      "@typescript-eslint/prefer-nullish-coalescing": "warn",
    },
  },
  {
    files: [
      "src/server/**/*.ts",
      "src/server/**/*.tsx",
      "src/app/api/**/*.ts",
      "src/test/**/*.ts",
      "src/test/**/*.tsx",
      "src/models/schedule.ts",
      "src/models/extensions/Transformations.ts",
      "src/models/extensions/ZonedDateTime.ts",
    ],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "temporal-polyfill",
              message:
                "Use Node.js 26 built-in global Temporal on the server instead of temporal-polyfill.",
            },
          ],
        },
      ],
    },
  },
  {
    files: [
      "src/app/**/*.ts",
      "src/app/**/*.tsx",
      "src/components/**/*.ts",
      "src/components/**/*.tsx",
      "src/hooks/**/*.ts",
      "src/hooks/**/*.tsx",
      "src/providers/**/*.ts",
      "src/providers/**/*.tsx",
      "src/lib/**/*.ts",
      "src/lib/**/*.tsx",
      "src/utils/**/*.ts",
      "src/utils/**/*.tsx",
      "src/trpc/**/*.ts",
      "src/trpc/**/*.tsx",
    ],
    ignores: ["src/app/api/**"],
    rules: {
      "no-restricted-globals": [
        "error",
        {
          name: "Temporal",
          message:
            "Safari does not support native Temporal yet; import { Temporal } from '@/lib/temporal' in browser/shared code.",
        },
      ],
    },
  },
  {
    files: frontend,
    ignores: ["src/app/api/**"],
    plugins: { shadcn, "neuron-ui": neuronUi },
    settings: { shadcn: { note: "See docs/internals/web-ui.md." } },
  },
  ...Object.entries(gates).map(([name, value]) => ({
    files: frontend,
    ignores: [
      "src/app/api/**",
      ...(legacy[name] ?? []),
      ...([
        "shadcn/require-static-classes",
        "shadcn/no-arbitrary-values",
        "shadcn/no-restyle",
        "neuron-ui/no-important-tailwind",
      ].includes(name)
        ? [ui]
        : []),
      ...(name === "neuron-ui/no-important-tailwind"
        ? ["src/components/fullcalendar/**"]
        : []),
    ],
    rules: { [name]: value },
  })),
  {
    files: ["src/**/*.{ts,tsx}", "eslint.config.js"],
    plugins: { "neuron-ui": neuronUi },
    rules: { "neuron-ui/require-suppression-reason": "error" },
  },
  {
    files: [...frontend, "src/trpc/**/*.{ts,tsx}"],
    ignores: ["src/app/api/**"],
    rules: { "no-restricted-imports": importRestrictions("") },
  },
  {
    files: ["src/components/ui/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": importRestrictions("src/components/ui/"),
    },
  },
  {
    files: ["src/components/members/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": importRestrictions("src/components/members/"),
    },
  },
  // Resolve relative shadow-folder imports by depth, without banning domain primitives.
  ...Array.from({ length: 8 }, (_, depth) => ({
    files: [`src/components/${"*/".repeat(depth)}*.{ts,tsx}`],
    rules: {
      "no-restricted-imports": importRestrictions(
        `src/components/${"example/".repeat(depth)}example.tsx`,
      ),
    },
  })),
  ...["ui", "members"].flatMap((area) =>
    Array.from({ length: 7 }, (_, depth) => ({
      files: [`src/components/${area}/${"*/".repeat(depth)}*.{ts,tsx}`],
      rules: {
        "no-restricted-imports": importRestrictions(
          `src/components/${area}/${"example/".repeat(depth)}example.tsx`,
        ),
      },
    })),
  ),
  ...[
    "src/lib/temporal.ts",
    "src/components/ui/avatar.tsx",
    ...new Set(
      Object.entries(legacy)
        .filter(([key]) => key.startsWith("imports/"))
        .flatMap(([, files]) => files),
    ),
  ].map((file) => ({
    files: [file],
    rules: { "no-restricted-imports": importRestrictions(file) },
  })),
  {
    linterOptions: {
      reportUnusedDisableDirectives: true,
    },
    languageOptions: {
      parserOptions: {
        projectService: true,
      },
    },
  },
);
