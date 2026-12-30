import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement, type ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { DashboardCheckInWidget } from "@/components/dashboard/dashboard-checkin-widget";
import { ScheduleItemRowTime } from "@/components/ui/schedule-item-row";
import { TimeZoneAbbreviation } from "@/components/ui/time-zone-abbreviation";
import { Temporal } from "@/lib/temporal";
import type { ListShiftWithPersonalStatus } from "@/models/shift";
import { clientApi } from "@/trpc/client";

// Renders as the browser does after hydration, when the zone is shown.
vi.mock("@/hooks/use-is-hydrated", () => ({ useIsHydrated: () => true }));
vi.mock("@/providers/client-time-zone-provider", () => ({
  useDisplayTimeZone: () => "Asia/Tokyo",
}));
vi.mock("@/components/utils/with-permission", () => ({
  WithPermission: ({ children }: { children: ReactNode }) => children,
}));

const startAt = Temporal.Instant.from("2026-07-15T19:00:00Z");
const endAt = startAt.add({ hours: 1 });

const renderTime = (props: Parameters<typeof ScheduleItemRowTime>[0]) =>
  renderToString(createElement(ScheduleItemRowTime, props));

/** The visible text of each child, in source order. */
const pieces = (html: string) =>
  [...html.matchAll(/<(?:span|small)[^>]*>(.*?)<\/(?:span|small)>/g)].map(
    ([, text]) => text!.replace(/<[^>]+>/g, ""),
  );

describe("TimeZoneAbbreviation", () => {
  it("shows the abbreviation and reads the zone's name", () => {
    const html = renderToString(
      createElement(TimeZoneAbbreviation, {
        abbreviation: "GMT+9",
        timeZone: "Asia/Tokyo",
      }),
    );
    expect(html).toContain('<span aria-hidden="true">GMT+9</span>');
    expect(html).toMatch(/class="sr-only select-none">Tokyo time</);
  });
});

describe("ScheduleItemRowTime after hydration", () => {
  it("names the zone right after the time, then the duration", () => {
    const html = renderTime({ startAt, endAt, timeZone: "Asia/Tokyo" });
    expect(html).toContain('data-time-lines="3"');
    const text = pieces(html).join(" | ");
    expect(text.indexOf("GMT+9")).toBeGreaterThan(text.indexOf("4:00 a.m."));
    expect(text.indexOf("1 hour")).toBeGreaterThan(text.indexOf("GMT+9"));
  });

  it.each(["America/Vancouver", "Canada/Pacific"])(
    "names no zone in %s",
    (timeZone) => {
      const html = renderTime({ startAt, endAt, timeZone });
      expect(html).not.toContain("aria-hidden");
      expect(html).not.toContain("data-time-lines");
    },
  );

  it("keeps a custom secondary with the zone", () => {
    const html = renderTime({
      startAt,
      timeZone: "Asia/Tokyo",
      secondary: "Started 20m ago",
    });
    expect(html).toContain("Started 20m ago");
    expect(html).toContain("GMT+9");
    expect(html).toContain('data-time-lines="3"');
  });

  it.each([false, ""])(
    "counts only two lines when secondary is %j",
    (secondary) => {
      const html = renderTime({ startAt, timeZone: "Asia/Tokyo", secondary });
      expect(html).toContain("GMT+9");
      expect(html).not.toContain("data-time-lines");
    },
  );
});

describe("DashboardCheckInWidget away from Vancouver", () => {
  const shift: ListShiftWithPersonalStatus = {
    id: "shift",
    date: "2026-07-15",
    startAt,
    endAt,
    canceled: false,
    termPublished: true,
    status: "scheduled",
    className: "Chair Fit",
    classDescription: null,
    assigned: true,
    attendance: undefined,
  };

  const renderTile = (now: Temporal.Instant) => {
    const queryClient = new QueryClient();
    return renderToString(
      createElement(
        QueryClientProvider,
        { client: queryClient },
        createElement(
          clientApi.Provider,
          {
            client: clientApi.createClient({ links: [] }),
            queryClient,
          } as Parameters<typeof clientApi.Provider>[0],
          createElement(DashboardCheckInWidget, {
            shift,
            now,
            checkingIn: false,
          }),
        ),
      ),
    );
  };

  it("names the zone after the countdown's time", () => {
    const html = renderTile(startAt.subtract({ hours: 48 }));
    expect(html).toContain("GMT+9");
    expect(html).toContain("Tokyo time");
  });

  // The button's label replaces its text, so the time must be a description.
  it("describes the check-in button with the time and its zone", () => {
    const html = renderTile(startAt.add({ minutes: 5 }));
    const describedBy = /aria-describedby="([^"]+)"/.exec(html)?.[1];
    expect(describedBy).toBeDefined();
    const [detailsId] = describedBy!.split(" ");
    const details = new RegExp(`id="${detailsId}"[^>]*>(.*?)</span></span>`)
      .exec(html)?.[1]
      ?.replace(/<[^>]+>/g, "");
    expect(details).toContain("GMT+9");
    expect(details).toContain("Tokyo time");
  });
});
