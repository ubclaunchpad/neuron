import { and, eq } from "drizzle-orm";
import { formatDate } from "@/lib/constants";
import { CoverageStatus } from "@/models/api/coverage";
import { UserStatus } from "@/models/interfaces";
import type { Drizzle, Transaction } from "@/server/db";
import { course, term } from "@/server/db/schema/course";
import { coverageRequest, shift } from "@/server/db/schema/shift";
import { user } from "@/server/db/schema/user";
import {
  getEffectiveShiftVolunteers,
  getMissingShiftVolunteerNames,
} from "@/server/services/entity/shiftRoster";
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

async function loadShiftForShare(tx: Transaction, shiftId: unknown) {
  if (typeof shiftId !== "string") return undefined;
  const [row] = await tx
    .select({
      canceled: shift.canceled,
      scheduleId: shift.scheduleId,
      startAt: shift.startAt,
      className: course.name,
      termPublished: term.published,
    })
    .from(shift)
    .innerJoin(course, eq(course.id, shift.courseId))
    .innerJoin(term, eq(term.id, course.termId))
    .where(eq(shift.id, shiftId))
    .for("share", { of: shift });
  return row;
}

async function loadValidReminderShift(tx: Transaction, shiftId: unknown) {
  const shiftRow = await loadShiftForShare(tx, shiftId);
  if (
    !shiftRow ||
    shiftRow.canceled ||
    !shiftRow.termPublished ||
    shiftRow.startAt <= new Date()
  ) {
    return undefined;
  }
  return shiftRow;
}

async function loadCoverageRequestForShare(
  tx: Transaction,
  coverageRequestId: unknown,
  shiftId: string,
) {
  if (typeof coverageRequestId !== "string") return undefined;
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
  return request;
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
  const shiftRow = await loadShiftForShare(tx, context.shiftId);
  if (!shiftRow || shiftRow.canceled) return null;

  const request = await loadCoverageRequestForShare(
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

  return { context };
}

export const notificationDeliveryPolicies: NotificationDeliveryPolicyMap = {
  "shift.cancelled": {
    async prepareFanout(tx, { context }) {
      const shiftRow = await loadShiftForShare(tx, context.shiftId);
      if (!shiftRow?.canceled) return null;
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
      const roster = await getEffectiveShiftVolunteers(
        tx,
        shiftRow.scheduleId,
        context.shiftId,
      );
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
      const shiftRow = await loadShiftForShare(tx, context.shiftId);
      if (!shiftRow || shiftRow.canceled || !shiftRow.termPublished) {
        return null;
      }
      const missing = await getMissingShiftVolunteerNames(
        tx,
        context.shiftId,
        shiftRow.scheduleId,
      );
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
      const shiftRow = await loadShiftForShare(tx, context.shiftId);
      if (!shiftRow || shiftRow.canceled) return null;
      const request = await loadCoverageRequestForShare(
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
      return { context };
    },
  },

  "coverage.available": {
    async prepareFanout(tx, { context, actorId }) {
      const shiftRow = await loadShiftForShare(tx, context.shiftId);
      if (!shiftRow || shiftRow.canceled || !shiftRow.termPublished) {
        return null;
      }
      const request = await loadCoverageRequestForShare(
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
      return { context };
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
