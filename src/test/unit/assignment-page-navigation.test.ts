import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requirePermission: vi.fn(),
  terms: vi.fn(),
  schedules: vi.fn(),
}));

vi.mock("@/lib/auth/guard", () => ({
  requirePermission: mocks.requirePermission,
}));
vi.mock("@/trpc/server", () => ({
  ssrApi: {
    term: { all: mocks.terms },
    assignment: { schedules: mocks.schedules },
  },
}));
vi.mock("@/components/schedule/assignments/assignment-config", () => ({
  USE_FAKE_VOLUNTEERS: true,
}));
vi.mock("@/components/schedule/assignments/assignment-preview-data", () => ({
  createAssignmentPreview: () => ({ schedules: [], volunteers: [] }),
}));
vi.mock("@/components/schedule/assignments/volunteer-assignments-view", () => ({
  VolunteerAssignmentsView: () => null,
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("not found");
  },
  redirect: (href: string) => {
    throw new Error(`redirect:${href}`);
  },
}));

import ClassAssignmentsPage from "@/app/(authorized)/classes/assignments/page";
import LegacyAssignmentsPage from "@/app/(authorized)/assignments/page";

describe("term-scoped volunteer planner navigation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.terms.mockResolvedValue([
      { id: "winter", name: "Winter 2027" },
      { id: "fall", name: "Fall 2026" },
    ]);
    mocks.schedules.mockResolvedValue({ schedules: [] });
  });

  it("uses the selected term and preserves the return category", async () => {
    const result = await ClassAssignmentsPage({
      searchParams: Promise.resolve({
        term: "fall",
        category: "category-creative--expressive",
      }),
    });
    expect(mocks.requirePermission).toHaveBeenCalledWith({
      permission: { classes: ["update"] },
    });
    expect(mocks.schedules).toHaveBeenCalledWith({ termId: "fall" });
    expect(result.props).toMatchObject({
      termName: "Fall 2026",
      returnCategory: "category-creative--expressive",
      initialData: { termId: "fall" },
    });
  });

  it("returns to Classes when no term is selected", async () => {
    await expect(
      ClassAssignmentsPage({ searchParams: Promise.resolve({}) }),
    ).rejects.toThrow("redirect:/classes");
    expect(mocks.schedules).not.toHaveBeenCalled();
  });

  it("does not silently substitute another term for an unknown ID", async () => {
    await expect(
      ClassAssignmentsPage({
        searchParams: Promise.resolve({ term: "missing" }),
      }),
    ).rejects.toThrow("not found");
    expect(mocks.schedules).not.toHaveBeenCalled();
  });

  it("redirects old links while preserving their term and filters", async () => {
    await expect(
      LegacyAssignmentsPage({
        searchParams: Promise.resolve({
          term: "winter",
          category: "category-online-exercise",
          assignmentFilters: "saved-filter",
        }),
      }),
    ).rejects.toThrow(
      "redirect:/classes/assignments?term=winter&category=category-online-exercise&assignmentFilters=saved-filter",
    );
  });
});
