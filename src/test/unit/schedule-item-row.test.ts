import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ScheduleItemRowTime } from "@/components/ui/schedule-item-row";
import { Temporal } from "@/lib/temporal";

const startAt = Temporal.Instant.from("2026-07-15T19:00:00Z");
const endAt = startAt.add({ hours: 1 });

describe("ScheduleItemRowTime", () => {
  // Runtimes disagree on zone abbreviations, so the server never renders one.
  it("leaves the zone out of the server render", () => {
    const html = renderToString(
      createElement(ScheduleItemRowTime, {
        startAt,
        endAt,
        timeZone: "Asia/Tokyo",
      }),
    );
    expect(html).toContain("1 hour");
    expect(html).not.toContain("GMT+9");
    expect(html).not.toContain("data-time-lines");
  });

  it("keeps custom secondary text beside the formatted time", () => {
    const html = renderToString(
      createElement(ScheduleItemRowTime, {
        startAt,
        timeZone: "UTC",
        secondary: "Started 20m ago",
      }),
    );
    expect(html).toContain("7:00 p.m.");
    expect(html).toContain("Started 20m ago");
  });
});
