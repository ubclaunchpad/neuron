import { describe, expect, it } from "vitest";
import {
  cancelledShift,
  localizeNotificationContext,
  notificationTypes,
  reminderWhen,
  shiftWhen,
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
          shifts: [cancelledShift(Temporal.Instant.from(shift.shiftStartAt))],
        },
      },
      "America/Toronto",
    );
    // The effective date belongs to the class, so it doesn't move.
    expect(cancelled.body(context)).toContain("Jan 20, 2027 (Vancouver time).");
    expect(cancelled.body(context)).toContain("Jan 26, 2027 (Toronto time)");

    const { text } = await cancelled.renderEmail(context);
    expect(text).toContain("Toronto time");
  });

  it("names the zone of a class's effective date when the shifts aren't in it", async () => {
    // 10 AM on January 25 in Tokyo.
    const startAt = Temporal.Instant.from("2027-01-25T01:00:00Z");
    const change = {
      ...cancellation,
      ...shiftWhen(startAt),
      scheduleChange: {
        from: "2027-01-25",
        timeZone: "Asia/Tokyo",
        shifts: [cancelledShift(startAt)],
      },
    };
    const vancouver = cancelledContext(change, "America/Vancouver");
    expect(cancelled.body(vancouver)).toContain(
      "changed from Jan 25, 2027 (Tokyo time). The following shifts were cancelled: Jan 24, 2027 (Vancouver time).",
    );
    expect((await cancelled.renderEmail(vancouver)).text).toContain(
      "January 25, 2027 (Tokyo time).",
    );
    expect(cancelled.body(cancelledContext(change, "Asia/Tokyo"))).toContain(
      "changed from Jan 25, 2027. The following shifts were cancelled: Jan 25, 2027 (Tokyo time).",
    );
  });

  // The previous release knows nothing of the instants. It reads these fields.
  it("carries the text an old server reads during a deploy", () => {
    const startAt = Temporal.Instant.from(shift.shiftStartAt);
    expect(shiftWhen(startAt).shiftDate).toContain("January 25, 2027");
    expect(reminderWhen(startAt)).toMatchObject({
      shiftDate: "January 25, 2027",
      shiftTime: "11:00 p.m.",
    });
    expect(cancelledShift(startAt)).toMatchObject({
      date: "2027-01-25",
      time: "11:00 p.m.",
    });

    // This release ignores it.
    const body = reminderBody(
      { ...shift, ...reminderWhen(startAt) },
      "America/Toronto",
    );
    expect(body).toContain("January 26, 2027 at 1:00 a.m. (Toronto time).");
    expect(body).not.toContain("11:00");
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
