/** Deterministic syntax-only UI guardrails. */
const rule = (description, create) => ({
  meta: {
    type: "problem",
    docs: { description },
    schema: [],
    messages: { violation: description },
  },
  create,
});
const controls = new Set([
  "Button",
  "Toggle",
  "ToggleGroupItem",
  "InputGroupButton",
  "SidebarTrigger",
]);
const staticValue = (node) =>
  node?.type === "Literal" ||
  (node?.type === "UnaryExpression" &&
    ["+", "-"].includes(node.operator) &&
    staticValue(node.argument)) ||
  (node?.type === "TemplateLiteral" && node.expressions.length === 0);
function hasImportantModifier(token) {
  let brackets = 0;
  for (let index = 0; index < token.length; index++) {
    const char = token[index];
    if (char === "\\") {
      index++;
      continue;
    }
    if (char === "[") brackets++;
    if (char === "]") brackets--;
    if (
      char === "!" &&
      brackets === 0 &&
      (index === 0 || token[index - 1] === ":" || index === token.length - 1)
    )
      return true;
  }
  return false;
}
function isClassString(node) {
  for (let parent = node.parent; parent; parent = parent.parent) {
    if (parent.type === "JSXAttribute") return parent.name.name === "className";
    if (
      parent.type === "CallExpression" &&
      parent.callee.type === "Identifier" &&
      ["cn", "cva"].includes(parent.callee.name)
    )
      return true;
    if (
      ["Statement", "Declaration"].some((suffix) =>
        parent.type.endsWith(suffix),
      )
    )
      break;
  }
  return false;
}
const plugin = {
  rules: {
    "no-native-title-tooltip": rule(
      "Use <Tooltip> or <Button tooltip={...}> instead of a native title tooltip.",
      (context) => ({
        JSXAttribute(node) {
          const tag = node.parent.name;
          if (
            node.name.name === "title" &&
            tag.type === "JSXIdentifier" &&
            ((/^[a-z]/.test(tag.name) &&
              !["iframe", "svg"].includes(tag.name)) ||
              controls.has(tag.name))
          )
            context.report({ node, messageId: "violation" });
        },
      }),
    ),
    "require-suppression-reason": rule(
      "Explain the suppression with -- <reason> or a comment immediately above it.",
      (context) => ({
        Program() {
          const comments = context.sourceCode.getAllComments();
          for (const [index, comment] of comments.entries()) {
            if (
              !/(?:eslint-disable(?:-next-line|-line)?\b|@ts-(?:ignore|expect-error|nocheck)\b)/.test(
                comment.value,
              )
            )
              continue;
            const previous = comments[index - 1];
            const above =
              previous &&
              previous.loc.end.line === comment.loc.start.line - 1 &&
              /[a-zA-Z]{3}/.test(previous.value) &&
              !/(?:eslint-disable|@ts-)/.test(previous.value);
            if (!/--\s*\S.*[a-zA-Z]/.test(comment.value) && !above)
              context.report({ node: comment, messageId: "violation" });
          }
        },
      }),
    ),
    "no-important-tailwind": rule(
      "Remove Tailwind ! overrides; use a UI variant or fix the owning component.",
      (context) => {
        const check = (node, value) => {
          if (
            isClassString(node) &&
            value.split(/\s+/).some(hasImportantModifier)
          )
            context.report({ node, messageId: "violation" });
        };
        return {
          Literal(node) {
            if (typeof node.value === "string") check(node, node.value);
          },
          TemplateLiteral(node) {
            for (const quasi of node.quasis) check(quasi, quasi.value.raw);
          },
        };
      },
    ),
    "no-static-inline-style": rule(
      "Use static Tailwind classes in the owning component instead of static inline styles.",
      (context) => ({
        JSXAttribute(node) {
          if (
            node.name.name !== "style" ||
            node.value?.type !== "JSXExpressionContainer"
          )
            return;
          const object = node.value.expression;
          if (
            object.type !== "ObjectExpression" ||
            object.properties.length === 0
          )
            return;
          if (
            object.properties.every(
              (property) =>
                property.type === "Property" &&
                !property.computed &&
                !(property.key.name ?? property.key.value ?? "")
                  .toString()
                  .startsWith("--") &&
                staticValue(property.value),
            )
          )
            context.report({ node, messageId: "violation" });
        },
      }),
    ),
  },
};

export default plugin;
