import { CoverageStatus } from "@/models/api/coverage";
import type { Drizzle, Transaction } from "@/server/db";
import {
  requesterAttendanceQuery,
  lockCoverageRequestForShare,
} from "@/server/services/entity/coverageQueries";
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

// A notice about a shift's time is stale once the shift moves again.
async function loadUpcomingShift(
  tx: Transaction,
  {
    shiftId,
    shiftStartAt,
    shiftEndAt,
  }: { shiftId: unknown; shiftStartAt?: string; shiftEndAt?: string },
) {
  const shiftRow = await lockShiftForShare(tx, shiftId);
  if (
    !shiftRow ||
    shiftRow.canceled ||
    !shiftRow.termPublished ||
    (shiftStartAt && shiftStartAt !== shiftRow.startAt.toString()) ||
    (shiftEndAt && shiftEndAt !== shiftRow.endAt.toString()) ||
    Temporal.Instant.compare(shiftRow.startAt, Temporal.Now.instant()) <= 0
  ) {
    return undefined;
  }
  return shiftRow;
}

// Coverage stays on a shift that moves, so its notices take the current time.
function atCurrentTime<TContext>(
  context: TContext,
  { startAt }: { startAt: Temporal.Instant },
): TContext {
  return { ...context, shiftStartAt: startAt.toString() };
}

function versionMatches(expected: unknown, actual: number): boolean {
  return typeof expected !== "number" || expected === actual;
}

async function validateCoverageFilled<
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
): Promise<{ context: TContext } | null> {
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

  return { context: atCurrentTime(context, shiftRow) };
}

export const notificationDeliveryPolicies: NotificationDeliveryPolicyMap = {
  "shift.cancelled": {
    async prepareFanout(tx, { context }) {
      const shiftRow = await lockShiftForShare(tx, context.shiftId);
      if (!shiftRow?.canceled || !shiftRow.termPublished) return null;
      return { context };
    },
  },

  "shift.moved": {
    async prepareFanout(tx, { context, audience }) {
      if (!(await loadUpcomingShift(tx, context))) return null;
      // The volunteer may have given the shift back since.
      const request = await lockCoverageRequestForShare(
        tx,
        context.coverageRequestId,
        context.shiftId,
      );
      return request?.status === CoverageStatus.resolved &&
        !Array.isArray(audience) &&
        audience.kind === "user" &&
        request.coveredByVolunteerUserId === audience.userId
        ? { context }
        : null;
    },
  },

  "shift.reminder": {
    async prepareFanout(tx, { context }) {
      const shiftRow = await loadUpcomingShift(tx, context);
      if (!shiftRow) return null;
      return {
        context,
        audience: { kind: "shift-volunteers", shiftId: context.shiftId },
      };
    },
    async prepareEmail(tx, { context, recipientUserId }) {
      const shiftRow = await loadUpcomingShift(tx, context);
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
          shiftStartAt: shiftRow.startAt.toString(),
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
      return { context: atCurrentTime(context, shiftRow) };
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
      return { context: atCurrentTime(context, shiftRow) };
    },
  },

  "coverage.filled": {
    async prepareFanout(tx, { context, actorId }) {
      return validateCoverageFilled(tx, context, actorId, undefined);
    },
  },

  "coverage.filled-personal": {
    async prepareFanout(tx, { context, actorId, audience }) {
      const fallbackRequesterId =
        !Array.isArray(audience) && audience.kind === "user"
          ? audience.userId
          : undefined;
      return validateCoverageFilled(tx, context, actorId, fallbackRequesterId);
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
