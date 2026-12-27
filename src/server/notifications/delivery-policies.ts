import { formatDate } from "@/server/lib/temporal";
import { CoverageStatus } from "@/models/api/coverage";
import type { Drizzle, Transaction } from "@/server/db";
import { getClassInstructorUserIds } from "@/server/services/entity/classQueries";
import {
  getEligibleCoverageVolunteerIds,
  requesterAttendanceQuery,
  lockCoverageRequestForShare,
} from "@/server/services/entity/coverageQueries";
import { getActiveUserRecipientsByRole } from "@/server/services/entity/userQueries";
import {
  getEffectiveShiftVolunteers,
  getMissingShiftVolunteerNames,
  lockShiftForShare,
} from "@/server/services/entity/shiftQueries";
import type { NotificationContextMap, NotificationType } from "./registry";
import type { Audience } from "./types";

export interface FanoutDeliveryInput<TContext = Record<string, unknown>> {
  context: TContext;
  actorId?: string;
  audience: Audience | Audience[];
}

export interface FanoutDeliveryResult<TContext = Record<string, unknown>> {
  context: TContext;
  audience?: Audience | Audience[];
  // Narrow the queued audience without inviting people added after the event.
  eligibleUserIds?: ReadonlySet<string>;
}

export interface EmailDeliveryInput<TContext = Record<string, unknown>> {
  context: TContext;
  actorId?: string;
  recipientUserId: string;
}

export interface EmailDeliveryResult<TContext = Record<string, unknown>> {
  context: TContext;
}

export interface NotificationDeliveryPolicy<
  TContext = Record<string, unknown>,
> {
  preparePreviewContext?(
    db: Drizzle,
    context: TContext,
  ): Promise<TContext | null>;
  prepareFanout(
    tx: Transaction,
    input: FanoutDeliveryInput<TContext>,
  ): Promise<FanoutDeliveryResult<TContext> | null>;
  prepareEmail?(
    tx: Transaction,
    input: EmailDeliveryInput<TContext>,
  ): Promise<EmailDeliveryResult<TContext> | null>;
}

export type NotificationDeliveryPolicyMap = {
  [K in NotificationType]: NotificationDeliveryPolicy<
    NotificationContextMap[K]
  >;
};

export function shallowEqualRecord(
  a: Record<string, unknown> | null | undefined,
  b: Record<string, unknown> | null | undefined,
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  return keysA.every(
    (key) => Object.hasOwn(b, key) && Object.is(a[key], b[key]),
  );
}

async function loadValidReminderShift(tx: Transaction, shiftId: unknown) {
  const shiftRow = await lockShiftForShare(tx, shiftId);
  if (
    !shiftRow ||
    shiftRow.canceled ||
    !shiftRow.termPublished ||
    Temporal.Instant.compare(shiftRow.startAt, Temporal.Now.instant()) <= 0
  ) {
    return undefined;
  }
  return shiftRow;
}

function versionMatches(expected: unknown, actual: number): boolean {
  return typeof expected !== "number" || expected === actual;
}

async function coverageStaffIds(tx: Transaction, classId: string) {
  const admins = await getActiveUserRecipientsByRole(tx, "admin");
  const instructors = await getClassInstructorUserIds(tx, classId);
  return new Set([...admins.map((admin) => admin.userId), ...instructors]);
}

async function validatedFilledClassId<
  TContext extends {
    shiftId: string;
    coverageRequestId: string;
    coverageRequestVersion?: number;
    requestingVolunteerUserId?: string;
  },
>(
  tx: Transaction,
  context: TContext,
  actorId: string | undefined,
  fallbackRequesterId: string | undefined,
): Promise<string | null> {
  const shiftRow = await lockShiftForShare(tx, context.shiftId);
  if (!shiftRow || shiftRow.canceled) return null;

  const request = await lockCoverageRequestForShare(
    tx,
    context.coverageRequestId,
    context.shiftId,
  );
  if (!request) return null;

  const requester =
    typeof context.requestingVolunteerUserId === "string"
      ? context.requestingVolunteerUserId
      : fallbackRequesterId;

  if (
    request.status !== CoverageStatus.resolved ||
    request.coveredByVolunteerUserId !== actorId ||
    (requester !== undefined &&
      request.requestingVolunteerUserId !== requester) ||
    !versionMatches(context.coverageRequestVersion, request.version)
  ) {
    return null;
  }

  return shiftRow.classId;
}

export const notificationDeliveryPolicies: NotificationDeliveryPolicyMap = {
  "shift.cancelled": {
    async prepareFanout(tx, { context }) {
      const shiftRow = await lockShiftForShare(tx, context.shiftId);
      if (!shiftRow?.canceled || !shiftRow.termPublished) return null;
      return { context };
    },
  },

  "shift.reminder": {
    async prepareFanout(tx, { context }) {
      const shiftRow = await loadValidReminderShift(tx, context.shiftId);
      if (!shiftRow) return null;
      return {
        context,
        audience: { kind: "shift-volunteers", shiftId: context.shiftId },
      };
    },
    async prepareEmail(tx, { context, recipientUserId }) {
      const shiftRow = await loadValidReminderShift(tx, context.shiftId);
      if (!shiftRow) return null;
      const roster = await getEffectiveShiftVolunteers(tx, context.shiftId);
      return roster.some((volunteer) => volunteer.userId === recipientUserId)
        ? { context }
        : null;
    },
  },

  "shift.no-checkin": {
    async preparePreviewContext(db, context) {
      if (typeof context.shiftId !== "string") return null;
      const missing = await getMissingShiftVolunteerNames(db, context.shiftId);
      if (missing.length === 0) return null;
      return {
        ...context,
        volunteerNames: missing.join(", "),
        volunteerCount: missing.length,
      };
    },
    async prepareFanout(tx, { context }) {
      const shiftRow = await lockShiftForShare(tx, context.shiftId);
      if (!shiftRow || shiftRow.canceled || !shiftRow.termPublished) {
        return null;
      }
      const missing = await getMissingShiftVolunteerNames(tx, context.shiftId);
      if (missing.length === 0) return null;
      return {
        context: {
          ...context,
          className: shiftRow.className,
          shiftDate: formatDate(shiftRow.startAt),
          volunteerNames: missing.join(", "),
          volunteerCount: missing.length,
        },
      };
    },
  },

  "coverage.requested": {
    async prepareFanout(tx, { context, actorId }) {
      const shiftRow = await lockShiftForShare(tx, context.shiftId);
      if (!shiftRow || shiftRow.canceled) return null;
      const request = await lockCoverageRequestForShare(
        tx,
        context.coverageRequestId,
        context.shiftId,
      );
      if (
        !request ||
        request.status === CoverageStatus.withdrawn ||
        request.requestingVolunteerUserId !== actorId
      ) {
        return null;
      }
      if (
        (
          await requesterAttendanceQuery(
            tx,
            context.shiftId,
            request.requestingVolunteerUserId,
          ).limit(1)
        ).length
      )
        return null;
      return {
        context,
        eligibleUserIds: await coverageStaffIds(tx, shiftRow.classId),
      };
    },
  },

  "coverage.available": {
    async prepareFanout(tx, { context, actorId }) {
      const shiftRow = await lockShiftForShare(tx, context.shiftId);
      if (!shiftRow || shiftRow.canceled || !shiftRow.termPublished) {
        return null;
      }
      const request = await lockCoverageRequestForShare(
        tx,
        context.coverageRequestId,
        context.shiftId,
      );
      if (
        request?.status !== CoverageStatus.open ||
        request.requestingVolunteerUserId !== actorId ||
        !versionMatches(context.coverageRequestVersion, request.version)
      ) {
        return null;
      }
      if (
        (
          await requesterAttendanceQuery(
            tx,
            context.shiftId,
            request.requestingVolunteerUserId,
          ).limit(1)
        ).length
      )
        return null;
      const eligible = await getEligibleCoverageVolunteerIds(tx, {
        classId: shiftRow.classId,
        shiftStartAt: shiftRow.startAt,
        shiftEndAt: shiftRow.endAt,
        excludeUserId: request.requestingVolunteerUserId,
      });
      return { context, eligibleUserIds: new Set(eligible) };
    },
  },

  "coverage.filled": {
    async prepareFanout(tx, { context, actorId }) {
      const classId = await validatedFilledClassId(
        tx,
        context,
        actorId,
        undefined,
      );
      if (!classId) return null;
      return { context, eligibleUserIds: await coverageStaffIds(tx, classId) };
    },
  },

  "coverage.filled-personal": {
    async prepareFanout(tx, { context, actorId, audience }) {
      const fallbackRequesterId =
        !Array.isArray(audience) && audience.kind === "user"
          ? audience.userId
          : undefined;
      const classId = await validatedFilledClassId(
        tx,
        context,
        actorId,
        fallbackRequesterId,
      );
      return classId ? { context } : null;
    },
  },
};

export function getNotificationDeliveryPolicy(
  type: string,
): NotificationDeliveryPolicy | undefined {
  if (!(type in notificationDeliveryPolicies)) return undefined;
  return notificationDeliveryPolicies[
    type as NotificationType
  ] as unknown as NotificationDeliveryPolicy;
}
