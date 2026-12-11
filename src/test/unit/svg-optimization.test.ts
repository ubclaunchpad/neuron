import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Use Node's native module loading, as Next's loader does, to cover SVGO's
// CommonJS dependencies requiring the ESM-only css-what security override.
const nodeRequire = createRequire(import.meta.url);
const svgLoader = nodeRequire("@svgr/webpack") as (
  this: {
    resourcePath: string;
    getOptions(): object;
    async(): (error: Error | null, source?: string) => void;
  },
  svg: string,
) => void;

function transformSvg(svg: string, resourcePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    svgLoader.call(
      {
        resourcePath,
        getOptions: () => ({
          icon: true,
          dimensions: false,
          expandProps: "start",
        }),
        async: () => (error, source) => {
          if (error) reject(error);
          else resolve(source!);
        },
      },
      svg,
    );
  });
}

describe("SVG optimization with the patched css-what", () => {
  it("inlines CSS using combinators and pseudo selectors", async () => {
    const source = await transformSvg(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">
        <style>.paint > rect:first-child { fill: #ff0000; }</style>
        <g class="paint">
          <rect width="10" height="10"/>
          <rect x="12" width="10" height="10"/>
        </g>
      </svg>`,
      path.resolve("public/assets/test-icon.svg"),
    );

    expect(source).toContain('fill: "red"');
    expect(source.match(/fill:/g)).toHaveLength(1);
    expect(source).not.toContain('createElement("style"');
    expect(source).toContain('viewBox: "0 0 24 24"');
  });

  it.each([
    "logo.svg",
    "icons/nav/classes.svg",
    "graphics/inactive-graphic.svg",
  ])(
    "transforms the application asset %s into a React component",
    async (asset) => {
      const resourcePath = path.resolve("public/assets", asset);
      const source = await transformSvg(
        fs.readFileSync(resourcePath, "utf8"),
        resourcePath,
      );

      expect(source).toContain('React.createElement("svg"');
      expect(source).toContain("export default");
      expect(source).toContain("viewBox:");
    },
  );
});
