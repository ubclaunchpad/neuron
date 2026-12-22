import { describe, expect, it } from "vitest";
import { cn } from "@/lib/utils";

describe("cn", () => {
  it("preserves standard font sizes alongside semantic text colors", () => {
    expect(cn("text-lg", "text-primary")).toBe("text-lg text-primary");
    expect(cn("text-lg text-primary-foreground")).toBe(
      "text-lg text-primary-foreground",
    );
  });

  it("resolves conflicting font sizes", () => {
    expect(cn("text-lg", "text-sm")).toBe("text-sm");
  });
});
