import { describe, expect, it } from "vitest";
import { Temporal } from "@/lib/temporal";
import {
  buildFilterInput,
  hasActiveCoverageFilters,
} from "@/components/coverage/filters/utils";
import {
  getCoverageTabForRequest,
  resolveCoverageTab,
} from "@/components/coverage/filters/hooks/use-coverage-tab";
import { parseFilterBarValues } from "@/components/ui/filter-bar";
import { escapeLikePattern } from "@/server/services/entity/coverageQueries";

const FIXED_NOW = Temporal.Instant.from("2026-05-01T18:00:00Z");

describe("resolveCoverageTab", () => {
  it("defaults to available for volunteers and falls back for admin-only tabs", () => {
    expect(resolveCoverageTab(null, false).tab).toBe("available");
    expect(resolveCoverageTab("upcoming", false).tab).toBe("available");
    expect(resolveCoverageTab("withdrawn", false).tab).toBe("available");
    expect(resolveCoverageTab("covering", false).tab).toBe("covering");
    expect(resolveCoverageTab("my-requests", false).tab).toBe("my-requests");
    expect(resolveCoverageTab("past", false).tab).toBe("past");
  });

  it("defaults to upcoming for admins and falls back for volunteer-only tabs", () => {
    expect(resolveCoverageTab(null, true).tab).toBe("upcoming");
    expect(resolveCoverageTab("available", true).tab).toBe("upcoming");
    expect(resolveCoverageTab("my-requests", true).tab).toBe("upcoming");
    expect(resolveCoverageTab("resolved", true).tab).toBe("resolved");
    expect(resolveCoverageTab("withdrawn", true).tab).toBe("withdrawn");
  });
});

describe("getCoverageTabForRequest", () => {
  it("routes volunteers to involvement-matching tabs", () => {
    expect(
      getCoverageTabForRequest({
        canViewAll: false,
        status: "open",
        phase: "open",
        started: false,
        isRequester: true,
        isCoverer: false,
      }),
    ).toBe("my-requests");

    expect(
      getCoverageTabForRequest({
        canViewAll: false,
        status: "resolved",
        phase: "resolved",
        started: false,
        isRequester: false,
        isCoverer: true,
      }),
    ).toBe("covering");

    expect(
      getCoverageTabForRequest({
        canViewAll: false,
        status: "resolved",
        phase: "resolved",
        started: true,
        isRequester: false,
        isCoverer: true,
      }),
    ).toBe("past");

    expect(
      getCoverageTabForRequest({
        canViewAll: false,
        status: "open",
        phase: "open",
        started: false,
        isRequester: false,
        isCoverer: false,
      }),
    ).toBe("available");
  });

  it("routes cancelled requests to history even if the displayed phase is stale", () => {
    expect(
      getCoverageTabForRequest({
        canViewAll: true,
        status: "cancelled",
        phase: "open",
        started: false,
        isRequester: false,
        isCoverer: false,
      }),
    ).toBe("past");
  });

  it("keeps admin status-based tabs", () => {
    expect(
      getCoverageTabForRequest({
        canViewAll: true,
        status: "open",
        phase: "open",
        started: false,
        isRequester: false,
        isCoverer: false,
      }),
    ).toBe("upcoming");

    expect(
      getCoverageTabForRequest({
        canViewAll: true,
        status: "resolved",
        phase: "resolved",
        started: false,
        isRequester: false,
        isCoverer: false,
      }),
    ).toBe("resolved");

    expect(
      getCoverageTabForRequest({
        canViewAll: true,
        status: "withdrawn",
        phase: "withdrawn",
        started: false,
        isRequester: false,
        isCoverer: false,
      }),
    ).toBe("withdrawn");

    expect(
      getCoverageTabForRequest({
        canViewAll: true,
        status: "open",
        phase: "cancelled",
        started: false,
        isRequester: false,
        isCoverer: false,
      }),
    ).toBe("past");
  });
});

describe("buildFilterInput", () => {
  it("maps volunteer tabs to involvement scopes", () => {
    expect(
      buildFilterInput("available", {}, { now: FIXED_NOW, timeZone: "UTC" }),
    ).toEqual({
      involvement: "available",
      status: "open",
      from: FIXED_NOW,
      sortOrder: "asc",
    });

    expect(
      buildFilterInput("covering", {}, { now: FIXED_NOW, timeZone: "UTC" }),
    ).toEqual({
      involvement: "covering",
      status: "resolved",
      from: FIXED_NOW,
      sortOrder: "asc",
    });

    expect(
      buildFilterInput("my-requests", {}, { now: FIXED_NOW, timeZone: "UTC" }),
    ).toEqual({
      involvement: "my-requests",
      sortOrder: "desc",
    });
  });

  it.each([
    ["America/Vancouver", "2026-05-01T07:00:00Z", "2026-05-03T06:59:59.999Z"],
    ["Asia/Tokyo", "2026-04-30T15:00:00Z", "2026-05-02T14:59:59.999Z"],
  ])("covers whole picked days in %s", (timeZone, from, to) => {
    const input = buildFilterInput(
      "resolved",
      { dateRange: { from: "2026-05-01", to: "2026-05-02" } },
      { timeZone },
    );
    expect(input.from?.toString()).toBe(from);
    expect(input.to?.toString()).toBe(to);
  });

  it("keeps the picked last day of a past range that includes today", () => {
    const today = FIXED_NOW.toZonedDateTimeISO("UTC").toPlainDate().toString();
    const input = buildFilterInput(
      "past",
      { dateRange: { from: today, to: today } },
      { now: FIXED_NOW, timeZone: "UTC" },
    );
    expect(input.from?.toString()).toBe(`${today}T00:00:00Z`);
    expect(input.to?.toString()).toBe(`${today}T23:59:59.999Z`);
    expect(input.pastOnly).toBe(true);
  });

  it.each(["upcoming", "available", "covering"] as const)(
    "keeps past shifts out of %s when the range starts earlier",
    (tab) => {
      const today = FIXED_NOW.toZonedDateTimeISO("UTC").toPlainDate();
      const fromFor = (day: Temporal.PlainDate) =>
        buildFilterInput(
          tab,
          { dateRange: { from: day.toString() } },
          { now: FIXED_NOW, timeZone: "UTC" },
        ).from?.toString();
      expect(fromFor(today)).toBe(FIXED_NOW.toString());
      const tomorrow = today.add({ days: 1 });
      expect(fromFor(tomorrow)).toBe(`${tomorrow.toString()}T00:00:00Z`);
    },
  );

  it("keeps the exact instants of links made before days were stored", () => {
    const from = "2026-05-01T07:00:00Z";
    const input = buildFilterInput(
      "resolved",
      { dateRange: { from } },
      { timeZone: "Asia/Tokyo" },
    );
    expect(input.from?.toString()).toBe(from);
  });

  it("strips admin-only filters when caller cannot view all shifts", () => {
    const input = buildFilterInput(
      "available",
      {
        locations: [{ label: "Online", value: "MeetingLink" }],
        classCategories: [
          { label: "Online Exercise", value: "Online Exercise" },
        ],
        preferredClasses: [{ label: "Only preferred", value: "only" }],
        scheduleFit: [
          { label: "No shift conflicts", value: "no-conflicts" },
          { label: "Matches my availability", value: "matches-availability" },
        ],
        categories: [{ label: "Health", value: "health" }],
        requestedBy: [
          { label: "Alice", value: "00000000-0000-4000-8000-000000000001" },
        ],
        coveredBy: [
          { label: "Bob", value: "00000000-0000-4000-8000-000000000002" },
        ],
      },
      {
        search: "  yoga  ",
        canViewAll: false,
        canPreferClasses: true,
        canFillCoverage: true,
        now: FIXED_NOW,
        timeZone: "UTC",
      },
    );

    expect(input).toEqual({
      involvement: "available",
      status: "open",
      from: FIXED_NOW,
      sortOrder: "asc",
      locationTypes: ["MeetingLink"],
      classCategories: ["Online Exercise"],
      search: "yoga",
      preferredClasses: "only",
      excludeConflicts: true,
      matchesAvailability: true,
    });
  });

  it("includes admin-only filters and omits volunteer schedule-fit filters for admins", () => {
    const input = buildFilterInput(
      "upcoming",
      {
        preferredClasses: [{ label: "Exclude preferred", value: "exclude" }],
        scheduleFit: [{ label: "No shift conflicts", value: "no-conflicts" }],
        categories: [{ label: "Emergency", value: "emergency" }],
        requestedBy: [
          { label: "Alice", value: "00000000-0000-4000-8000-000000000001" },
        ],
        coveredBy: [
          { label: "Bob", value: "00000000-0000-4000-8000-000000000002" },
        ],
      },
      {
        canViewAll: true,
        canPreferClasses: false,
        canFillCoverage: false,
        now: FIXED_NOW,
        timeZone: "UTC",
      },
    );

    expect(input).toEqual({
      status: "open",
      from: FIXED_NOW,
      sortOrder: "asc",
      categories: ["emergency"],
      requestingVolunteerIds: ["00000000-0000-4000-8000-000000000001"],
      coveringVolunteerIds: ["00000000-0000-4000-8000-000000000002"],
    });
  });
});

describe("hasActiveCoverageFilters", () => {
  const allowed = {
    canViewAll: true,
    canPreferClasses: true,
    canFillCoverage: true,
  };

  it("detects empty, search, array, and dateRange states", () => {
    expect(hasActiveCoverageFilters({}, "", allowed)).toBe(false);
    expect(hasActiveCoverageFilters({}, "   ", allowed)).toBe(false);
    expect(hasActiveCoverageFilters({}, "chair", allowed)).toBe(true);
    expect(
      hasActiveCoverageFilters(
        { preferredClasses: [{ label: "Only preferred", value: "only" }] },
        "",
        allowed,
      ),
    ).toBe(true);
    expect(
      hasActiveCoverageFilters({ preferredClasses: [] }, "", allowed),
    ).toBe(false);
    // One choice, so an old value isn't skipped for a later valid one.
    expect(
      hasActiveCoverageFilters(
        {
          preferredClasses: [
            { label: "Old", value: "old" },
            { label: "Exclude preferred", value: "exclude" },
          ],
        },
        "",
        allowed,
      ),
    ).toBe(false);
    expect(
      hasActiveCoverageFilters(
        { locations: [{ label: "Online", value: "MeetingLink" }] },
        "",
        allowed,
      ),
    ).toBe(true);
    expect(
      hasActiveCoverageFilters(
        { dateRange: { from: "2026-05-01T00:00:00Z" } },
        "",
        allowed,
      ),
    ).toBe(true);
  });

  it("ignores role-inaccessible filter keys when permissions are supplied", () => {
    expect(
      hasActiveCoverageFilters(
        { categories: [{ label: "Health", value: "health" }] },
        "",
        { canViewAll: false, canPreferClasses: true, canFillCoverage: true },
      ),
    ).toBe(false);

    expect(
      hasActiveCoverageFilters(
        { preferredClasses: [{ label: "Only preferred", value: "only" }] },
        "",
        { canViewAll: true, canPreferClasses: false, canFillCoverage: false },
      ),
    ).toBe(false);
  });

  it("drops malformed timestamps, non-array options, and invalid enums/UUIDs without throwing", () => {
    const input = buildFilterInput(
      "available",
      {
        classes: [{ label: "Bad", value: "not-a-uuid" }],
        dateRange: { from: "not-a-date", to: "also-invalid" },
        locations: [{ label: "Unknown", value: "Mars" }],
        preferredClasses: [{ label: "Bad", value: "invalid" }],
      },
      {
        canViewAll: false,
        canPreferClasses: true,
        canFillCoverage: true,
        now: FIXED_NOW,
        timeZone: "UTC",
      },
    );

    expect(input).toEqual({
      involvement: "available",
      status: "open",
      from: FIXED_NOW,
      sortOrder: "asc",
    });
  });
});

describe("parseFilterBarValues", () => {
  it("sanitizes malformed JSON payloads from URL params", () => {
    expect(parseFilterBarValues("not-json")).toBeNull();
    expect(parseFilterBarValues(encodeURIComponent("[]"))).toBeNull();
    expect(parseFilterBarValues(encodeURIComponent("null"))).toBeNull();
    expect(
      parseFilterBarValues(
        encodeURIComponent(
          JSON.stringify({
            preferredClasses: true,
            locations: [
              { label: "Online", value: "MeetingLink" },
              { label: 123, value: "bad" },
              null,
            ],
            dateRange: { from: "2026-05-01T00:00:00Z", to: 42 },
            badRange: { from: 123 },
          }),
        ),
      ),
    ).toEqual({
      locations: [{ label: "Online", value: "MeetingLink" }],
      dateRange: { from: "2026-05-01T00:00:00Z" },
    });
  });
});

describe("escapeLikePattern", () => {
  it("escapes backslash, percent, and underscore characters", () => {
    expect(escapeLikePattern("100% impact_360 \\ test")).toBe(
      "100\\% impact\\_360 \\\\ test",
    );
  });
});
