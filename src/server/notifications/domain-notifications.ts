import { and, eq, inArray } from "drizzle-orm";
import { CoverageStatus } from "@/models/api/coverage";
import { UserStatus } from "@/models/interfaces";
import type { Drizzle, Transaction } from "@/server/db";
import { coverageRequest, shift } from "@/server/db/schema/shift";
import {
  instructorToSchedule,
  volunteerToSchedule,
} from "@/server/db/schema/schedule";
import { user } from "@/server/db/schema/user";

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
  const { shiftId, coverageRequestId } = context;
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
        ? { type, shiftId, coverageRequestId, actorId }
        : null;
    default:
      return undefined;
  }
}

export async function notificationSourceStillApplies(
  tx: Transaction,
  source: NotificationDeliverySource,
  recipientUserId?: string,
): Promise<boolean> {
  const { type, shiftId } = source;
  const [shiftRow] = await tx
    .select({ canceled: shift.canceled, scheduleId: shift.scheduleId })
    .from(shift)
    .where(eq(shift.id, shiftId))
    .for("share");
  if (!shiftRow || shiftRow.canceled) return false;
  if (!("coverageRequestId" in source)) {
    if (type !== "shift.reminder" || recipientUserId === undefined) return true;
    const roster = await getEffectiveShiftVolunteers(
      tx,
      shiftRow.scheduleId,
      shiftId,
    );
    return roster.some((volunteer) => volunteer.userId === recipientUserId);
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
  return (
    request.status === CoverageStatus.resolved &&
    request.coveredByVolunteerUserId === actorId
  );
}

/**
 * Get the effective volunteer roster for a shift, accounting for coverage swaps.
 * Original volunteers with resolved coverage are replaced by covering volunteers.
 */
export async function getEffectiveShiftVolunteers(
  db: Drizzle | Transaction,
  scheduleId: string,
  shiftId: string,
) {
  // Get all original volunteers for the schedule
  const originalVolunteers = await db
    .select({
      userId: volunteerToSchedule.volunteerUserId,
      email: user.email,
      name: user.name,
      lastName: user.lastName,
    })
    .from(volunteerToSchedule)
    .innerJoin(user, eq(user.id, volunteerToSchedule.volunteerUserId))
    .where(
      and(
        eq(volunteerToSchedule.scheduleId, scheduleId),
        eq(user.status, UserStatus.active),
      ),
    );

  // Get resolved coverage requests for this shift
  const resolvedCoverage = await db
    .select({
      requestingVolunteerUserId: coverageRequest.requestingVolunteerUserId,
      coveredByVolunteerUserId: coverageRequest.coveredByVolunteerUserId,
    })
    .from(coverageRequest)
    .where(
      and(
        eq(coverageRequest.shiftId, shiftId),
        eq(coverageRequest.status, CoverageStatus.resolved),
      ),
    );

  // Build sets for quick lookup
  const replacedUserIds = new Set(
    resolvedCoverage.map((c) => c.requestingVolunteerUserId),
  );
  const coveringUserIds = resolvedCoverage
    .map((c) => c.coveredByVolunteerUserId)
    .filter((id): id is string => id != null);

  // Start with original volunteers minus those replaced by coverage
  const effectiveVolunteers = originalVolunteers
    .filter((v) => !replacedUserIds.has(v.userId))
    .map((v) => ({
      userId: v.userId,
      email: v.email,
      name: `${v.name} ${v.lastName}`,
    }));

  // Add covering volunteers
  if (coveringUserIds.length > 0) {
    const coveringUsers = await db
      .select({
        userId: user.id,
        email: user.email,
        name: user.name,
        lastName: user.lastName,
      })
      .from(user)
      .where(
        and(
          inArray(user.id, coveringUserIds),
          eq(user.status, UserStatus.active),
        ),
      );

    for (const u of coveringUsers) {
      effectiveVolunteers.push({
        userId: u.userId,
        email: u.email,
        name: `${u.name} ${u.lastName}`,
      });
    }
  }

  return effectiveVolunteers;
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
