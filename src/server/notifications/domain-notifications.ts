import { and, eq } from "drizzle-orm";
import { formatDate } from "@/lib/constants";
import { CoverageStatus } from "@/models/api/coverage";
import { UserStatus } from "@/models/interfaces";
import type { Drizzle, Transaction } from "@/server/db";
import { course, term } from "@/server/db/schema/course";
import { coverageRequest, shift } from "@/server/db/schema/shift";
import { instructorToSchedule } from "@/server/db/schema/schedule";
import { user } from "@/server/db/schema/user";
import {
  getEffectiveShiftVolunteers,
  getMissingShiftVolunteerNames,
} from "@/server/services/entity/shiftRoster";
import type { ShiftNoCheckinContext } from "./registry";
import type { Audience } from "./types";

export type NotificationDeliverySource =
  | {
      type: "shift.reminder" | "shift.no-checkin" | "shift.cancelled";
      shiftId: string;
    }
  | {
      type:
        | "coverage.requested"
        | "coverage.available"
        | "coverage.filled"
        | "coverage.filled-personal";
      shiftId: string;
      coverageRequestId: string;
      coverageRequestVersion?: number;
      actorId?: string;
      requestingVolunteerUserId?: string;
    };

export function getNotificationDeliverySource({
  type,
  context,
  actorId,
  audience,
}: {
  type: string;
  context: Record<string, unknown>;
  actorId?: string;
  audience?: Audience | Audience[];
}): NotificationDeliverySource | null | undefined {
  const {
    shiftId,
    coverageRequestId,
    coverageRequestVersion,
    requestingVolunteerUserId,
  } = context;
  switch (type) {
    case "shift.reminder":
    case "shift.no-checkin":
    case "shift.cancelled":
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
            coverageRequestVersion:
              typeof coverageRequestVersion === "number"
                ? coverageRequestVersion
                : undefined,
            actorId,
            requestingVolunteerUserId:
              typeof requestingVolunteerUserId === "string"
                ? requestingVolunteerUserId
                : type === "coverage.filled-personal" &&
                    audience &&
                    !Array.isArray(audience) &&
                    audience.kind === "user"
                  ? audience.userId
                  : undefined,
          }
        : null;
    default:
      return undefined;
  }
}

export async function isActiveRecipient(
  tx: Transaction,
  userId: string,
): Promise<boolean> {
  const [recipient] = await tx
    .select({ status: user.status })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);
  return recipient?.status === UserStatus.active;
}

export async function notificationSourceStillApplies(
  tx: Transaction,
  source: NotificationDeliverySource,
  delivery?: { recipientUserId: string },
): Promise<boolean> {
  if (
    delivery?.recipientUserId &&
    !(await isActiveRecipient(tx, delivery.recipientUserId))
  ) {
    return false;
  }

  const { type, shiftId } = source;
  const [shiftRow] = await tx
    .select({
      canceled: shift.canceled,
      scheduleId: shift.scheduleId,
      startAt: shift.startAt,
      termPublished: term.published,
    })
    .from(shift)
    .innerJoin(course, eq(course.id, shift.courseId))
    .innerJoin(term, eq(term.id, course.termId))
    .where(eq(shift.id, shiftId))
    .for("share", { of: shift });
  if (!shiftRow) return false;
  if (type === "shift.cancelled") return shiftRow.canceled;
  if (shiftRow.canceled) return false;
  if (
    (type === "shift.reminder" ||
      type === "shift.no-checkin" ||
      type === "coverage.available") &&
    !shiftRow.termPublished
  ) {
    return false;
  }
  if (type === "shift.reminder" && shiftRow.startAt <= new Date()) return false;
  if (!("coverageRequestId" in source)) {
    if (!delivery || type !== "shift.reminder") return true;
    const roster = await getEffectiveShiftVolunteers(
      tx,
      shiftRow.scheduleId,
      shiftId,
    );
    return roster.some(
      (volunteer) => volunteer.userId === delivery.recipientUserId,
    );
  }
  const { coverageRequestId, actorId, coverageRequestVersion } = source;
  const [request] = await tx
    .select({
      status: coverageRequest.status,
      version: coverageRequest.version,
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
    return (
      request.status !== CoverageStatus.withdrawn &&
      request.requestingVolunteerUserId === actorId
    );
  }
  if (type === "coverage.available") {
    return (
      request.status === CoverageStatus.open &&
      request.requestingVolunteerUserId === actorId &&
      (coverageRequestVersion === undefined ||
        request.version === coverageRequestVersion)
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
    (requester === undefined ||
      request.requestingVolunteerUserId === requester) &&
    (coverageRequestVersion === undefined ||
      request.version === coverageRequestVersion)
  );
}

export async function getCurrentNoCheckinContext(
  tx: Transaction,
  shiftId: string,
): Promise<ShiftNoCheckinContext | undefined> {
  const [row] = await tx
    .select({
      startAt: shift.startAt,
      canceled: shift.canceled,
      scheduleId: shift.scheduleId,
      className: course.name,
      termPublished: term.published,
    })
    .from(shift)
    .innerJoin(course, eq(course.id, shift.courseId))
    .innerJoin(term, eq(term.id, course.termId))
    .where(eq(shift.id, shiftId))
    .for("share", { of: shift });
  if (!row || row.canceled || !row.termPublished) return;

  const missing = await getMissingShiftVolunteerNames(
    tx,
    shiftId,
    row.scheduleId,
  );
  if (missing.length === 0) return;
  return {
    shiftId,
    className: row.className,
    shiftDate: formatDate(row.startAt),
    volunteerNames: missing.join(", "),
    volunteerCount: missing.length,
  };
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
