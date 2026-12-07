import { and, eq } from "drizzle-orm";
import { CoverageStatus } from "@/models/api/coverage";
import { UserStatus } from "@/models/interfaces";
import type { Drizzle, Transaction } from "@/server/db";
import { coverageRequest, shift } from "@/server/db/schema/shift";
import { instructorToSchedule } from "@/server/db/schema/schedule";
import { user } from "@/server/db/schema/user";
import {
  getEffectiveShiftVolunteers,
  getMissingShiftVolunteerNames,
} from "@/server/services/entity/shiftRoster";

export type NotificationDeliverySource =
  | { type: "shift.reminder" | "shift.no-checkin"; shiftId: string }
  | {
      type:
        | "coverage.requested"
        | "coverage.available"
        | "coverage.filled"
        | "coverage.filled-personal";
      shiftId: string;
      coverageRequestId: string;
      actorId?: string;
      requestingVolunteerUserId?: string;
    };

export function getNotificationDeliverySource({
  type,
  context,
  actorId,
}: {
  type: string;
  context: Record<string, unknown>;
  actorId?: string;
}): NotificationDeliverySource | null | undefined {
  const { shiftId, coverageRequestId, requestingVolunteerUserId } = context;
  switch (type) {
    case "shift.reminder":
    case "shift.no-checkin":
      return typeof shiftId === "string" ? { type, shiftId } : null;
    case "coverage.requested":
    case "coverage.available":
    case "coverage.filled":
    case "coverage.filled-personal":
      return typeof shiftId === "string" &&
        typeof coverageRequestId === "string"
        ? {
            type,
            shiftId,
            coverageRequestId,
            actorId,
            requestingVolunteerUserId:
              typeof requestingVolunteerUserId === "string"
                ? requestingVolunteerUserId
                : undefined,
          }
        : null;
    default:
      return undefined;
  }
}

export async function notificationSourceStillApplies(
  tx: Transaction,
  source: NotificationDeliverySource,
  delivery?: { recipientUserId: string; missingVolunteerNames?: string },
): Promise<boolean> {
  const { type, shiftId } = source;
  const [shiftRow] = await tx
    .select({ canceled: shift.canceled, scheduleId: shift.scheduleId })
    .from(shift)
    .where(eq(shift.id, shiftId))
    .for("share");
  if (!shiftRow || shiftRow.canceled) return false;
  if (!("coverageRequestId" in source)) {
    if (!delivery) return true;
    if (type === "shift.no-checkin") {
      const missing = await getMissingShiftVolunteerNames(
        tx,
        shiftId,
        shiftRow.scheduleId,
      );
      return (
        missing.length > 0 &&
        (delivery.missingVolunteerNames === undefined ||
          missing.join(", ") === delivery.missingVolunteerNames)
      );
    }
    const roster = await getEffectiveShiftVolunteers(
      tx,
      shiftRow.scheduleId,
      shiftId,
    );
    return roster.some(
      (volunteer) => volunteer.userId === delivery.recipientUserId,
    );
  }
  const { coverageRequestId, actorId } = source;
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
  const requester =
    source.requestingVolunteerUserId ??
    (type === "coverage.filled-personal"
      ? delivery?.recipientUserId
      : undefined);
  return (
    request.status === CoverageStatus.resolved &&
    request.coveredByVolunteerUserId === actorId &&
    (requester === undefined || request.requestingVolunteerUserId === requester)
  );
}

export async function getShiftNotificationRecipients(
  db: Drizzle | Transaction,
  shiftId: string,
) {
  const [shiftRow] = await db
    .select({ scheduleId: shift.scheduleId })
    .from(shift)
    .where(eq(shift.id, shiftId));
  if (!shiftRow) return [];

  const volunteers = await getEffectiveShiftVolunteers(
    db,
    shiftRow.scheduleId,
    shiftId,
  );
  const instructors = await db
    .select({ userId: user.id, email: user.email })
    .from(instructorToSchedule)
    .innerJoin(user, eq(user.id, instructorToSchedule.instructorUserId))
    .where(
      and(
        eq(instructorToSchedule.scheduleId, shiftRow.scheduleId),
        eq(user.status, UserStatus.active),
      ),
    );
  return [...volunteers, ...instructors];
}
