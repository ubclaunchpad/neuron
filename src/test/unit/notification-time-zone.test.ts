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
const moved = notificationTypes["shift.moved"];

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

  it("lists the shifts cancelled with a schedule in the recipient's zone", async () => {
    const context = cancelledContext(
      {
        ...cancellation,
        cancelReason: "Closed",
        scheduleChange: {
          schedule: "Mondays weekly, 10–11PM Vancouver time",
          shifts: [cancelledShift(Temporal.Instant.from(shift.shiftStartAt))],
        },
      },
      "America/Toronto",
    );
    expect(cancelled.body(context)).toBe(
      "The remaining shifts for Yoga (Mondays weekly, 10–11PM Vancouver time) are cancelled: Jan 26, 2027 (Toronto time). Reason: Closed.",
    );
    const { text } = await cancelled.renderEmail(context);
    expect(text).toContain("Yoga (Mondays weekly, 10–11PM Vancouver time)");
    expect(text).toContain("starting Jan 26, 2027.");
    expect(text).toContain("Cancelled shift (Toronto time)");
    expect(text).toContain("Jan 26, 2027 at 1:00 a.m.");
  });

  it("gives a moved shift's old and new times in the recipient's zone", async () => {
    // From 11 PM to 8 PM on January 25 in Vancouver.
    const move = {
      ...shift,
      ...shiftWhen(Temporal.Instant.from("2027-01-26T03:00:00Z")),
      shiftEndAt: "2027-01-26T04:00:00Z",
      previousStartAt: "2027-01-26T06:00:00Z",
      previousEndAt: "2027-01-26T07:00:00Z",
    };
    const context = (timeZone: string) =>
      localizeNotificationContext(move, timeZone) as unknown as Parameters<
        typeof moved.body
      >[0];
    expect(moved.body(context("America/Vancouver"))).toContain(
      "on January 25, 2027 is now 8:00 p.m. – 9:00 p.m. (Vancouver time), previously 11:00 p.m. – 12:00 a.m.",
    );
    // The old time was after midnight in Toronto.
    const toronto = context("America/Toronto");
    expect(moved.body(toronto)).toContain(
      "on January 25, 2027 is now 10:00 p.m. – 11:00 p.m. (Toronto time), previously January 26, 2027, 1:00 a.m. – 2:00 a.m. If",
    );
    const { text } = await moved.renderEmail(toronto);
    expect(text).toContain("(Toronto time)");
    expect(text).toContain("Previously January 26, 2027, 1:00 a.m.");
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
              shifts: [{ date: "2026-05-13", time: "2:00 PM" }],
            },
          },
          "America/Toronto",
        ),
      ),
    ).toBe(
      "The remaining shifts for Yoga are cancelled: May 13, 2026 (Vancouver time).",
    );
  });
});
