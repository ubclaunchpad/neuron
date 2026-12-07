import { and, eq } from "drizzle-orm";
import { CoverageStatus } from "@/models/api/coverage";
import type { Transaction } from "@/server/db";
import { coverageRequest, shift } from "@/server/db/schema/shift";
import type { Audience } from "@/server/notifications/types";
import type { RegisteredJob } from "../types";

export type ProcessNotificationPayload = {
  type: string;
  audience: Audience | Audience[];
  context: Record<string, unknown>;
  actorId?: string;
  idempotencyKey?: string;
  excludeUserIds?: string[];
};

export const processNotificationJob: RegisteredJob<ProcessNotificationPayload> =
  {
    name: "jobs.process-notification",
    retryOpts: {
      retryLimit: 3,
      retryDelay: 30,
      retryBackoff: true,
    },
    handler: async (payload, { cradle, isCancelled }) => {
      if (await isCancelled?.()) return;
      await cradle.notificationService.processNotification({
        type: payload.type,
        audience: payload.audience,
        context: payload.context,
        actorId: payload.actorId,
        idempotencyKey: payload.idempotencyKey,
        excludeUserIds: payload.excludeUserIds,
        shouldDispatch: async (tx) =>
          (await sourceStillApplies(tx, payload)) && !(await isCancelled?.()),
      });
    },
  };

// Hold the source locks through fan-out so a committed cancellation cannot
// slip between validation and the notification and email-job writes.
async function sourceStillApplies(
  tx: Transaction,
  { type, context, actorId }: ProcessNotificationPayload,
): Promise<boolean> {
  const isCoverageAnnouncement =
    type === "coverage.requested" || type === "coverage.available";
  const isCoverageFulfillment =
    type === "coverage.filled" || type === "coverage.filled-personal";
  const isShiftCheck = type === "shift.reminder" || type === "shift.no-checkin";
  if (!isCoverageAnnouncement && !isCoverageFulfillment && !isShiftCheck) {
    return true;
  }

  const { shiftId, coverageRequestId } = context;
  if (typeof shiftId !== "string") return false;
  const [shiftRow] = await tx
    .select({ canceled: shift.canceled })
    .from(shift)
    .where(eq(shift.id, shiftId))
    .for("share");
  if (!shiftRow || shiftRow.canceled) return false;
  if (isShiftCheck) return true;
  if (typeof coverageRequestId !== "string") return false;

  const [request] = await tx
    .select({
      status: coverageRequest.status,
      requestingVolunteerUserId: coverageRequest.requestingVolunteerUserId,
      coveredByVolunteerUserId: coverageRequest.coveredByVolunteerUserId,
    })
    .from(coverageRequest)
    .where(
      and(
        eq(coverageRequest.id, coverageRequestId),
        eq(coverageRequest.shiftId, shiftId),
      ),
    )
    .for("share");
  if (!request) return false;

  if (type === "coverage.requested") {
    return request.status !== CoverageStatus.withdrawn;
  }
  if (type === "coverage.available") {
    return (
      request.status === CoverageStatus.open &&
      request.requestingVolunteerUserId === actorId
    );
  }
  return (
    request.status === CoverageStatus.resolved &&
    request.coveredByVolunteerUserId === actorId
  );
}
