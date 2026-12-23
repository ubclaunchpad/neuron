import { describe, expect, it } from "vitest";
import { TermEditSchema } from "@/components/classes/list/content/term-form/schema";
import { CreateTermInput, UpdateTermInput } from "@/models/api/term";

const term = { name: "Spring", startDate: "2026-01-05", endDate: "2026-04-30" };

describe("TermEditSchema holidays", () => {
  it("accepts and drops rows with no dates", () => {
    const result = TermEditSchema.safeParse({
      ...term,
      holidays: [
        { from: "", to: "" },
        { from: "2026-02-16", to: "2026-02-20" },
      ],
    });

    expect(result.success).toBe(true);
    expect(result.data?.holidays).toEqual([
      { from: "2026-02-16", to: "2026-02-20" },
    ]);
  });

  it("reports a half-filled row at its on-screen index", () => {
    const result = TermEditSchema.safeParse({
      ...term,
      holidays: [
        { from: "", to: "" },
        { from: "2026-02-16", to: "" },
      ],
    });

    expect(result.error?.issues.map((issue) => issue.path.join("."))).toEqual([
      "holidays.1.to",
    ]);
  });

  it("rejects a saved row whose dates were both cleared", () => {
    const result = TermEditSchema.safeParse({
      ...term,
      holidays: [
        { id: "7f9c2b0e-3d4a-4c8e-9b1f-2a6d5e8c0f13", from: "", to: "" },
      ],
    });

    expect(result.error?.issues.map((issue) => issue.path.join("."))).toEqual([
      "holidays.0.from",
    ]);
  });

  it("reports an inverted term range on the end date", () => {
    const result = TermEditSchema.safeParse({
      ...term,
      startDate: "2026-04-30",
      endDate: "2026-01-05",
      holidays: [],
    });

    expect(result.error?.issues.map((issue) => issue.path.join("."))).toEqual([
      "endDate",
    ]);
  });

  it("rejects a range that ends before it starts", () => {
    const result = TermEditSchema.safeParse({
      ...term,
      holidays: [{ from: "2026-02-20", to: "2026-02-16" }],
    });

    expect(result.error?.issues.map((issue) => issue.path.join("."))).toEqual([
      "holidays.0.to",
    ]);
  });
});

describe("term API inputs", () => {
  const id = "3f8b8f3e-5b8e-4c1a-9a51-2d3c7b0e4f10";

  // Unpublishing has its own procedure; a save may only publish.
  it.each([
    ["create", () => CreateTermInput.safeParse({ ...term, published: false })],
    [
      "update",
      () => UpdateTermInput.safeParse({ ...term, id, published: false }),
    ],
  ])("rejects published: false on %s", (_, parse) => {
    expect(parse().success).toBe(false);
  });

  it("accepts published: true or omitted", () => {
    expect(
      CreateTermInput.safeParse({ ...term, published: true }).success,
    ).toBe(true);
    expect(UpdateTermInput.safeParse({ ...term, id }).success).toBe(true);
  });
});
