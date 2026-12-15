import type { Rule } from "eslint";
declare const plugin: {
  rules: Record<
    | "no-native-title-tooltip"
    | "require-suppression-reason"
    | "no-important-tailwind"
    | "no-static-inline-style",
    Rule.RuleModule
  >;
};
export default plugin;
