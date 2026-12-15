import { describe, expect, it } from "vitest";
import { cn } from "@/lib/utils";

describe("cn", () => {
  it("preserves custom font sizes alongside semantic text colors", () => {
    expect(cn("text-md", "text-primary")).toBe("text-md text-primary");
    expect(cn("text-md text-primary-foreground")).toBe(
      "text-md text-primary-foreground",
    );
  });

  it("resolves conflicting font sizes", () => {
    expect(cn("text-md", "text-sm")).toBe("text-sm");
  });
});
