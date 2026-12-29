import { describe, expect, it } from "vitest";
import { groupByDate } from "@/components/notifications/utils";
import { Temporal } from "@/lib/temporal";
import type { ListNotification } from "@/models/notification";

// Past dates only: Vancouver offsets after October 2026 depend on the tzdata version.
const vancouver = "America/Vancouver";

const at = (dateTime: string, zone = vancouver) =>
  Temporal.PlainDateTime.from(dateTime).toZonedDateTime(zone);

const notification = (
  id: string,
  createdAt: string | Temporal.Instant,
): ListNotification => ({
  id,
  type: "shift_reminder",
  title: id,
  body: "",
  linkUrl: undefined,
  read: false,
  archived: false,
  createdAt:
    typeof createdAt === "string" ? at(createdAt).toInstant() : createdAt,
});

const labelled = (now: Temporal.ZonedDateTime, items: ListNotification[]) =>
  groupByDate(items, now).map(({ label, items }) => [
    label,
    items.map((n) => n.id),
  ]);

const grouped = (now: string, items: ListNotification[]) =>
  labelled(at(now), items);

describe("groupByDate", () => {
  it("returns no groups for no notifications", () => {
    expect(grouped("2026-02-01T09:00", [])).toEqual([]);
  });

  it("lists last month's recent notifications under This Week only", () => {
    expect(
      grouped("2026-02-01T09:00", [
        notification("today", "2026-02-01T08:00"),
        notification("jan-31", "2026-01-31T12:00"),
        notification("jan-25", "2026-01-25T00:00"),
        notification("jan-24", "2026-01-24T23:59:59.999"),
      ]),
    ).toEqual([
      ["Today", ["today"]],
      ["This Week", ["jan-31", "jan-25"]],
      ["Older", ["jan-24"]],
    ]);
  });

  it.each([
    // On the 7th the week still reaches into last month, so This Month is empty.
    [
      "2026-02-07T09:00",
      [
        ["Today", ["feb-7"]],
        ["This Week", ["feb-1", "jan-31"]],
        ["Older", ["jan-30"]],
      ],
    ],
    // On the 8th the week starts on the 1st and last month is all Older.
    [
      "2026-02-08T09:00",
      [
        ["This Week", ["feb-7", "feb-1"]],
        ["Older", ["jan-31", "jan-30"]],
      ],
    ],
  ])("groups the first days of a month on %s", (now, expected) => {
    expect(
      grouped(now, [
        notification("feb-7", "2026-02-07T00:00"),
        notification("feb-1", "2026-02-01T00:00"),
        notification("jan-31", "2026-01-31T23:59:59.999"),
        notification("jan-30", "2026-01-30T23:59:59.999"),
      ]),
    ).toEqual(expected);
  });

  it("splits a month into all four groups at their boundaries", () => {
    expect(
      grouped("2026-03-20T09:00", [
        notification("today", "2026-03-20T00:00"),
        notification("yesterday", "2026-03-19T23:59:59.999"),
        notification("week-start", "2026-03-13T00:00"),
        notification("month", "2026-03-12T23:59:59.999"),
        notification("month-start", "2026-03-01T00:00"),
        notification("older", "2026-02-28T23:59:59.999"),
      ]),
    ).toEqual([
      ["Today", ["today"]],
      ["This Week", ["yesterday", "week-start"]],
      ["This Month", ["month", "month-start"]],
      ["Older", ["older"]],
    ]);
  });

  it("uses local midnight rather than the UTC date for Today", () => {
    // 23:30 in Vancouver is already the next day in UTC.
    expect(
      grouped("2026-02-01T09:00", [
        notification("today", "2026-02-01T00:00"),
        notification("last-night", "2026-01-31T23:30"),
      ]),
    ).toEqual([
      ["Today", ["today"]],
      ["This Week", ["last-night"]],
    ]);
  });

  it.each([
    // A week that loses an hour (167 hours) when daylight saving time starts.
    [
      "2025-03-10T12:00",
      "2025-03-03T00:00",
      "2025-03-02T23:59:59.999",
      "This Month",
    ],
    // A week that gains an hour (169 hours) when daylight saving time ends.
    [
      "2025-11-03T12:00",
      "2025-10-27T00:00",
      "2025-10-26T23:59:59.999",
      "Older",
    ],
  ])(
    "starts This Week at local midnight across a clock change on %s",
    (now, weekStart, beforeWeek, beforeWeekGroup) => {
      expect(
        grouped(now, [
          notification("week-start", weekStart),
          notification("before-week", beforeWeek),
        ]),
      ).toEqual([
        ["This Week", ["week-start"]],
        [beforeWeekGroup, ["before-week"]],
      ]);
    },
  );

  it("starts This Week at midnight in a zone whose clocks skip midnight", () => {
    // Havana skipped from 00:00 to 01:00 on 2025-03-09, so that day starts at 01:00.
    const havana = "America/Havana";
    expect(
      labelled(at("2025-03-09T12:00", havana), [
        notification("week-start", at("2025-03-02T00:30", havana).toInstant()),
        notification(
          "before-week",
          at("2025-03-01T23:59:59.999", havana).toInstant(),
        ),
      ]),
    ).toEqual([
      ["This Week", ["week-start"]],
      ["This Month", ["before-week"]],
    ]);
  });

  it.each([
    "2026-01-01T00:00",
    "2026-02-01T09:00",
    "2026-02-07T23:59",
    "2026-02-08T00:00",
    "2025-03-10T12:00", // Week includes the start of daylight saving time
    "2025-11-03T12:00", // Week includes the end of daylight saving time
  ])("puts every notification in exactly one group on %s", (now) => {
    const end = at(now);
    // Step by instant so the repeated hour when clocks fall back is included.
    const items = Array.from({ length: 40 * 24 }, (_, hour) =>
      notification(`n${hour}`, end.toInstant().subtract({ hours: hour })),
    );
    const ids = groupByDate(items, end).flatMap((g) =>
      g.items.map((n) => n.id),
    );
    expect(ids).toHaveLength(items.length);
    expect(new Set(ids)).toEqual(new Set(items.map((n) => n.id)));
  });
});
