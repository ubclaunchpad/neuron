import type { CoverageRequestDB } from "@/server/db/schema";
import type { CoverageRequestCategory, CoverageStatus } from "./api/coverage";
import type { EmbeddedShift } from "./shift";
import {
  getCoverageVolunteer,
  getEmbeddedVolunteer,
  type Volunteer,
} from "./volunteer";

export type CoverageRequest = {
  id: string;
  shift: EmbeddedShift;
  requestedAt: Temporal.Instant;
  status: CoverageStatus;
  requesterCheckedIn: boolean;
  category: CoverageRequestCategory;
  details: string;
  comments?: string;
  requestingVolunteer: Volunteer;
  coveringVolunteer?: Volunteer;
  /** Only populated for volunteer viewers: true when this shift overlaps another shift they are working. */
  hasScheduleConflict?: boolean;
  /** Only populated for volunteer viewers: true/false against their weekly availability, or null when unset. */
  matchesAvailability?: boolean | null;
};

export function buildCoverageRequest(
  coverageDB: CoverageRequestDB,
  shift: EmbeddedShift,
  requestingVolunteer: Volunteer,
  coveringVolunteer?: Volunteer,
  requesterCheckedIn = false,
  scheduleFit?: {
    hasScheduleConflict?: boolean;
    matchesAvailability?: boolean | null;
  },
): CoverageRequest {
  return {
    id: coverageDB.id,
    shift,
    requestedAt: coverageDB.requestedAt,
    status: coverageDB.status,
    requesterCheckedIn,
    category: coverageDB.category,
    details: coverageDB.details,
    comments: coverageDB.comments ?? undefined,
    requestingVolunteer: requestingVolunteer,
    coveringVolunteer: coveringVolunteer,
    hasScheduleConflict: scheduleFit?.hasScheduleConflict,
    matchesAvailability: scheduleFit?.matchesAvailability,
  } as const;
}

export function getSingleCoverageRequest(r: CoverageRequest) {
  return {
    id: r.id,
    shift: r.shift,
    requestedAt: r.requestedAt,
    status: r.status,
    requesterCheckedIn: r.requesterCheckedIn,
    category: r.category,
    details: r.details,
    comments: r.comments,
    requestingVolunteer: getEmbeddedVolunteer(r.requestingVolunteer),
    coveringVolunteer: r.coveringVolunteer
      ? getEmbeddedVolunteer(r.coveringVolunteer)
      : undefined,
  } as const;
}

export function getEmbeddedCoverageRequest(r: CoverageRequest) {
  return {
    id: r.id,
    shift: r.shift,
    requestedAt: r.requestedAt,
    status: r.status,
    requesterCheckedIn: r.requesterCheckedIn,
    requestingVolunteer: getEmbeddedVolunteer(r.requestingVolunteer),
    coveringVolunteer: r.coveringVolunteer
      ? getEmbeddedVolunteer(r.coveringVolunteer)
      : undefined,
  } as const;
}

export type SingleCoverageRequest = ReturnType<typeof getSingleCoverageRequest>;
export type EmbeddedCoverageRequest = ReturnType<
  typeof getEmbeddedCoverageRequest
>;

export function getListCoverageRequestBase(
  r: CoverageRequest,
  { includeContact }: { includeContact: boolean },
) {
  return {
    id: r.id,
    shift: r.shift,
    requestedAt: r.requestedAt,
    status: r.status,
    requesterCheckedIn: r.requesterCheckedIn,
    requestingVolunteer: getCoverageVolunteer(
      r.requestingVolunteer,
      includeContact,
    ),
    coveringVolunteer: r.coveringVolunteer
      ? getCoverageVolunteer(r.coveringVolunteer, includeContact)
      : undefined,
    hasScheduleConflict: r.hasScheduleConflict,
    matchesAvailability: r.matchesAvailability,
  } as const;
}

export function getListCoverageRequestWithReason(r: CoverageRequest) {
  return {
    ...getListCoverageRequestBase(r, { includeContact: true }),
    category: r.category,
    details: r.details,
    comments: r.comments,
  } as const;
}

export type ListCoverageRequestBase = ReturnType<
  typeof getListCoverageRequestBase
>;
export type ListCoverageRequestWithReason = ReturnType<
  typeof getListCoverageRequestWithReason
>;
