import { and, eq, inArray, isNotNull } from "drizzle-orm";
import { CoverageStatus } from "@/models/api/coverage";
import { UserStatus } from "@/models/interfaces";
import type { Drizzle, Transaction } from "@/server/db";
import {
  coverageRequest,
  shift,
  shiftAttendance,
} from "@/server/db/schema/shift";
import {
  instructorToSchedule,
  volunteerToSchedule,
} from "@/server/db/schema/schedule";
import { user } from "@/server/db/schema/user";

/**
 * Get the effective volunteer roster for a shift, accounting for coverage swaps.
 * Original volunteers with resolved coverage are replaced by covering volunteers.
 */
export async function getEffectiveShiftVolunteers(
  db: Drizzle | Transaction,
  scheduleId: string,
  shiftId: string,
  { activeOnly = true } = {},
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
        activeOnly ? eq(user.status, UserStatus.active) : undefined,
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
        isNotNull(coverageRequest.coveredByVolunteerUserId),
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
          activeOnly ? eq(user.status, UserStatus.active) : undefined,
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

  return Array.from(
    new Map(
      effectiveVolunteers.map((volunteer) => [volunteer.userId, volunteer]),
    ).values(),
  );
}

export async function getMissingShiftVolunteerNames(
  db: Drizzle | Transaction,
  shiftId: string,
  scheduleId?: string,
): Promise<string[]> {
  if (!scheduleId) {
    const [row] = await db
      .select({ scheduleId: shift.scheduleId })
      .from(shift)
      .where(eq(shift.id, shiftId));
    if (!row) return [];
    scheduleId = row.scheduleId;
  }
  const roster = await getEffectiveShiftVolunteers(db, scheduleId, shiftId);
  if (roster.length === 0) return [];
  const attendance = await db
    .select({ userId: shiftAttendance.userId })
    .from(shiftAttendance)
    .where(eq(shiftAttendance.shiftId, shiftId));
  const checkedIn = new Set(attendance.map((row) => row.userId));
  return roster
    .filter(({ userId }) => !checkedIn.has(userId))
    .map(({ name }) => name)
    .sort();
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
