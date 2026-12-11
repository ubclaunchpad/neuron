import { createRequire } from "node:module";
import path from "node:path";
import { describe, expect, it } from "vitest";

// The security override upgrades css-what from 6 to ESM-only 8 while SVGO 3
// and css-select 5 remain CommonJS. Use Node's native loading, as Next's
// loader does, so Vitest's module interop cannot hide an incompatible require.
// CSS inlining exercises selector parsing and matching to verify these older
// consumers still work with the forced major upgrade.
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
});
