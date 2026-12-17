import { describe, expect, it } from "vitest";
import {
  ENTITY_ACCENT_TOKENS,
  getEntityAccentColor,
} from "@/lib/entity-accent";

describe("getEntityAccentColor", () => {
  it("defines 16 sequential entity accent CSS variable tokens", () => {
    expect(ENTITY_ACCENT_TOKENS).toHaveLength(16);
    expect(ENTITY_ACCENT_TOKENS).toEqual(
      Array.from(
        { length: 16 },
        (_, index) => `var(--entity-accent-${index + 1})`,
      ),
    );
  });

  it("returns a deterministic CSS variable for identical seeds", () => {
    const first = getEntityAccentColor("Chair Yoga");
    const second = getEntityAccentColor("Chair Yoga");

    expect(first).toBe(second);
    expect(ENTITY_ACCENT_TOKENS).toContain(first);
  });

  it("handles empty and undefined seeds without throwing or returning raw colors", () => {
    const fromUndefined = getEntityAccentColor(undefined);
    const fromEmpty = getEntityAccentColor("");

    expect(ENTITY_ACCENT_TOKENS).toContain(fromUndefined);
    expect(ENTITY_ACCENT_TOKENS).toContain(fromEmpty);
    expect(fromUndefined).toMatch(/^var\(--entity-accent-(?:[1-9]|1[0-6])\)$/);
  });

  it("distributes across multiple semantic tokens for distinct seeds", () => {
    const seeds = [
      "Chair Yoga",
      "Art from the Heart",
      "Music Therapy",
      "Strength & Balance",
      "Book Club",
      "Gardening",
      "Watercolor",
      "Walking Group",
      "Meditation",
      "Tai Chi",
      "Sing-Along",
      "Trivia",
    ];
    const uniqueTokens = new Set(
      seeds.map((seed) => getEntityAccentColor(seed)),
    );

    expect(uniqueTokens.size).toBeGreaterThan(1);
    for (const token of uniqueTokens) {
      expect(ENTITY_ACCENT_TOKENS).toContain(token);
    }
  });
});
