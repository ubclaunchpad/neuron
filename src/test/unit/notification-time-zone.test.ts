import { describe, expect, it } from "vitest";
import {
  localizeNotificationContext,
  notificationTypes,
} from "@/server/notifications/registry";

const reminder = notificationTypes["shift.reminder"];
const cancelled = notificationTypes["shift.cancelled"];

const shift = {
  shiftId: "shift",
  className: "Yoga",
  // 11 PM on January 25 in Vancouver.
  shiftStartAt: "2027-01-26T06:00:00Z",
};
const cancellation = {
  ...shift,
  cancelReason: "",
  cancelledByName: "Alex Chen",
};

function reminderBody(context: Record<string, unknown>, timeZone: string) {
  return reminder.body(
    localizeNotificationContext(context, timeZone) as unknown as Parameters<
      typeof reminder.body
    >[0],
  );
}
function cancelledContext(context: Record<string, unknown>, timeZone: string) {
  return localizeNotificationContext(
    context,
    timeZone,
  ) as unknown as Parameters<typeof cancelled.body>[0];
}

describe("notification times", () => {
  it("gives each recipient the day and time in their zone", () => {
    const vancouver = reminderBody(shift, "America/Vancouver");
    expect(vancouver).toContain("January 25, 2027");
    expect(vancouver).toContain("(Vancouver time)");

    const toronto = reminderBody(shift, "America/Toronto");
    expect(toronto).toContain("January 26, 2027");
    expect(toronto).toContain("(Toronto time)");
  });

  it("labels the zone in the email", async () => {
    const { text } = await cancelled.renderEmail(
      cancelledContext(cancellation, "America/Toronto"),
    );
    expect(text).toContain("January 26, 2027");
    expect(text).toContain("(Toronto time)");
  });

  it("lists shifts displaced by a schedule change in the recipient's zone", async () => {
    const context = cancelledContext(
      {
        ...cancellation,
        scheduleChange: {
          from: "2027-01-20",
          shifts: [{ startAt: shift.shiftStartAt }],
        },
      },
      "America/Toronto",
    );
    // The effective date belongs to the class, so it doesn't move.
    expect(cancelled.body(context)).toContain("Jan 20");
    expect(cancelled.body(context)).toContain("Jan 26, 2027 (Toronto time)");

    const { text } = await cancelled.renderEmail(context);
    expect(text).toContain("Toronto time");
  });

  it("keeps the text of jobs queued before contexts carried an instant", () => {
    const legacy = {
      shiftId: "shift",
      className: "Yoga",
      shiftDate: "May 13, 2026",
      shiftTime: "2:00 PM",
    };
    expect(reminderBody(legacy, "America/Toronto")).toBe(
      "Your shift for Yoga is on May 13, 2026 at 2:00 PM.",
    );
    expect(
      cancelled.body(
        cancelledContext(
          {
            shiftId: "shift",
            className: "Yoga",
            shiftDate: "May 13, 2026",
            cancelReason: "",
            cancelledByName: "Alex Chen",
            scheduleChange: {
              from: "2026-05-01",
              shifts: [{ date: "2026-05-13", time: "2:00 PM" }],
            },
          },
          "America/Toronto",
        ),
      ),
    ).toContain("May 13");
  });
});
