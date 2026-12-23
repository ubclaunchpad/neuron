import { RuleTester, type Linter as ESLintLinter } from "eslint";
import { describe, it, expect } from "vitest";
import { parser } from "typescript-eslint";
import plugin from "../../../eslint-plugin-neuron-ui/index.mjs";

RuleTester.describe = describe;
RuleTester.it = it;
const tester = new RuleTester({
  languageOptions: {
    ecmaVersion: "latest",
    sourceType: "module",
    parserOptions: { ecmaFeatures: { jsx: true } },
  },
});
const invalid = (code: string) => ({
  code,
  errors: [{ messageId: "violation" }],
});
tester.run("no-native-title-tooltip", plugin.rules["no-native-title-tooltip"], {
  valid: [
    '<ConfirmDialog title="Delete" />',
    '<ClassCategorySection title="Class" />',
    '<iframe title="Video" />',
    '<svg title="Icon" />',
    '<Button tooltip="Save" />',
    '<div aria-label="Save" />',
  ],
  invalid: [
    '<div title="Save" />',
    '<Button title="Save" />',
    "<Toggle title={label} />",
    '<ToggleGroupItem title="X" />',
    '<InputGroupButton title="X" />',
    '<SidebarTrigger title="X" />',
  ].map(invalid),
});
tester.run(
  "require-suppression-reason",
  plugin.rules["require-suppression-reason"],
  {
    valid: [
      "// @ts-ignore -- Upstream declarations omit this field.\nfoo()",
      "// Upstream declarations omit this field.\n// @ts-expect-error\nfoo()",
      "/* eslint-disable no-alert -- The browser integration requires alert. */",
      "// Ordinary comment",
      "// Avoid adding eslint-disable here",
      "// Avoid adding @ts-ignore here",
      "// Upstream declarations omit this field.\n// @ts-ignore\n// @ts-expect-error\nfoo()",
      "// @ts-nocheck -- Generated upstream declarations are incomplete.",
    ],
    invalid: [
      "// @ts-ignore\nfoo()",
      "// @ts-expect-error\nfoo()",
      "// @ts-nocheck",
      "/* eslint-disable no-alert */",
      "// eslint-disable-next-line no-alert\nalert(1)",
      "alert(1) // eslint-disable-line no-alert",
      "// Explanation\n\n// @ts-ignore\nfoo()",
    ].map(invalid),
  },
);
tester.run("no-important-tailwind", plugin.rules["no-important-tailwind"], {
  valid: [
    '<div className="p-2 hover:bg-muted" />',
    'cn("p-2", active && "text-primary")',
    'cn("p-2", status === "done!" && "font-bold")',
    '<div className={msg === "Hi!" ? "p-2" : "p-4"} />',
    'cn("done!" && "p-2")',
    'cn(flag ? "p-2" : "p-4")',

    'const message = "Important!"',
    '<Dialog title="Important!" />',
    '<div className="bg-[url(https://example.com/!icon)]" />',
    '<div className="bg-[url(data:!icon)]" />',
  ],
  invalid: [
    '<div className="!p-2" />',
    '<div className="hover:p-2!" />',
    'cn("md:!p-2")',
    'cn(status === "done!" && "!font-bold")',
    '<div className={flag ? "!p-2" : "p-4"} />',
    'cva("p-2", { variants: { size: { sm: "p-1!" } } })',
    "<div className={`!p-2 ${extra}`} />",
  ].map(invalid),
});
tester.run("no-static-inline-style", plugin.rules["no-static-inline-style"], {
  valid: [
    "<div style={{ width }} />",
    '<div style={{ "--avatar-bg": "red" }} />',
    "<div style={{ width: 10, height }} />",
    "<div style={{ ...styles }} />",
    "<div style={{ [key]: 10 }} />",
    "<div style={styles} />",
    "<div style={{}} />",
    {
      code: "<div style={{ width } as React.CSSProperties} />",
      languageOptions: { parser },
    },
    {
      code: '<div style={{ "--avatar-bg": "red" } satisfies React.CSSProperties} />',
      languageOptions: { parser },
    },
  ],
  invalid: [
    ...[
      "<div style={{ width: 10 }} />",
      '<div style={{ color: "red", marginTop: -2 }} />',
      "<div style={{ display: `flex` }} />",
    ].map(invalid),
    {
      ...invalid('<div style={{ color: "red" } as React.CSSProperties} />'),
      languageOptions: { parser },
    },
    {
      ...invalid(
        '<div style={{ color: "red" } satisfies React.CSSProperties} />',
      ),
      languageOptions: { parser },
    },
    {
      ...invalid(
        '<div style={({ color: "red" } as React.CSSProperties) satisfies React.CSSProperties} />',
      ),
      languageOptions: { parser },
    },
  ],
});

// Check the final flat-config merge: later import rules replace earlier rules.
describe("frontend import guardrails", () => {
  // Loading the Next/TypeScript ESLint configuration can exceed Vitest's 5s default on a cold run.
  it("bans the removed shared primitives folder without blocking domain primitives", async () => {
    const { ESLint, Linter } = await import("eslint");
    const eslint = new ESLint();
    for (const [filename, relative] of [
      ["src/components/example.tsx", "./primitives/button"],
      ["src/components/ui/example.tsx", "../primitives/button"],
      ["src/components/classes/edit/example.tsx", "../../primitives/button"],
      [
        "src/components/classes/edit/content/example.tsx",
        "../../../primitives/button",
      ],
      ["src/components/settings/settings-dialog.tsx", "../primitives/button"],
    ]) {
      const config = await eslint.calculateConfigForFile(filename!);
      const lint = (source: string) =>
        new Linter().verify(`import { Button } from "${source}";`, {
          rules: {
            "no-restricted-imports": (config as ESLintLinter.Config).rules?.[
              "no-restricted-imports"
            ],
          },
        });
      for (const source of [
        relative!,
        "@/components/primitives/button",
        "../../components/primitives/button",
      ])
        expect(lint(source)).toHaveLength(1);
      for (const source of [
        "@/components/classes/primitives/star-class-button",
        "@/components/coverage/primitives/fill-coverage-button",
      ])
        expect(lint(source)).toHaveLength(0);
    }
    const config = await eslint.calculateConfigForFile(
      "src/components/classes/edit/example.tsx",
    );
    expect(
      new Linter().verify(
        'import { StarClassButton } from "../primitives/star-class-button";',
        {
          rules: {
            "no-restricted-imports": (config as ESLintLinter.Config).rules?.[
              "no-restricted-imports"
            ],
          },
        },
      ),
    ).toHaveLength(0);
  }, 15_000);
  it("preserves Temporal restrictions alongside feature and recipe boundaries", async () => {
    const { ESLint, Linter } = await import("eslint");
    const eslint = new ESLint();
    const filenames = [
      "src/components/example.tsx",
      "src/components/settings/settings-dialog.tsx",
      "src/components/schedule/shift-item.tsx",
      "src/components/ui/button.tsx",
      "src/components/members/example.tsx",
    ];
    for (const filename of filenames) {
      const config = (await eslint.calculateConfigForFile(
        filename,
      )) as ESLintLinter.Config;
      const messages = new Linter().verify(
        'import { Temporal } from "temporal-polyfill";',
        {
          rules: {
            "no-restricted-imports": config.rules?.["no-restricted-imports"],
          },
        },
      );
      expect(messages).toHaveLength(1);
      expect(messages[0]?.ruleId).toBe("no-restricted-imports");
    }
    const config = (await eslint.calculateConfigForFile(
      "src/components/example.tsx",
    )) as ESLintLinter.Config;
    for (const code of [
      'import { buttonVariants } from "@/components/ui/button";',
      'import { badgeVariants as recipe } from "../ui/badge";',
      'import { toggleVariants } from "./ui/toggle";',
      'import { backgroundColors } from "@/components/ui/avatar";',
      'import { List } from "@/components/members/list";',
      'import { backgroundColors } from "../ui/avatar";',
      'import { backgroundColors } from "./ui/avatar";',
      'import { ListStateWrapper } from "../members/list";',
      'import { ListStateWrapper } from "./members/list";',
    ]) {
      expect(
        new Linter().verify(code, {
          rules: {
            "no-restricted-imports": config.rules?.["no-restricted-imports"],
          },
        }),
      ).toHaveLength(1);
    }
    for (const [filename, code] of [
      [
        "src/components/schedule/shift-item.tsx",
        'import { backgroundColors } from "../ui/avatar";',
      ],
      [
        "src/app/(authorized)/schedule/schedule-list-view.tsx",
        'import { ListStateWrapper } from "@/components/members/list";',
      ],
      [
        "src/components/coverage/list/coverage-list-view.tsx",
        'import { ListStateWrapper } from "@/components/members/list";',
      ],
    ] as const) {
      const blocked = (await eslint.calculateConfigForFile(
        filename,
      )) as ESLintLinter.Config;
      expect(
        new Linter().verify(code, {
          rules: {
            "no-restricted-imports": blocked.rules?.["no-restricted-imports"],
          },
        }),
      ).toHaveLength(1);
    }
    for (const [filename, code] of [
      [
        "src/components/members/example.tsx",
        'import { ListStateWrapper } from "../members/list";',
      ],
      [
        "src/components/ui/avatar.tsx",
        'import { backgroundColors } from "./ui/avatar";',
      ],
    ] as const) {
      const exemption = (await eslint.calculateConfigForFile(
        filename,
      )) as ESLintLinter.Config;
      expect(
        new Linter().verify(code, {
          rules: {
            "no-restricted-imports": exemption.rules?.["no-restricted-imports"],
          },
        }),
      ).toHaveLength(0);
    }
    const wrapper = (await eslint.calculateConfigForFile(
      "src/lib/temporal.ts",
    )) as ESLintLinter.Config;
    expect(
      new Linter().verify('import { Temporal } from "temporal-polyfill";', {
        rules: {
          "no-restricted-imports": wrapper.rules?.["no-restricted-imports"],
        },
      }),
    ).toHaveLength(0);
  });
});
