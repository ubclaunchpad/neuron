import type { Temporal } from "@/lib/temporal";
import type { ListCoverageRequestBase } from "@/models/coverage";
import type { ShiftCoverageSummary } from "@/models/shift";

// Only open requests can expire. Completed handoffs keep their outcome.
export function coveragePhase(
  status: ShiftCoverageSummary["status"],
  started: boolean,
  cancelled: boolean,
  hasReplacement = true,
  requesterCheckedIn = false,
) {
  if (status === "withdrawn" || status === "cancelled") return status;
  if (status === "resolved") return hasReplacement ? "resolved" : "missing";
  if (cancelled) return "cancelled";
  if (requesterCheckedIn) return "checked-in";
  return started ? "expired" : "open";
}

export function coverageRequestPhase(
  request: Pick<
    ListCoverageRequestBase,
    "status" | "shift" | "requesterCheckedIn"
  > &
    Partial<Pick<ListCoverageRequestBase, "coveringVolunteer">>,
  now: Temporal.Instant,
) {
  return coveragePhase(
    request.status,
    now.epochMilliseconds >= request.shift.startAt.epochMilliseconds,
    !!request.shift.canceled,
    !!request.coveringVolunteer,
    request.requesterCheckedIn,
  );
}

export type CoveragePhase = ReturnType<typeof coveragePhase>;

export const coverageBadges = {
  open: { label: "Open", color: "info" },
  "checked-in": { label: "Not covered", color: "muted" },
  missing: { label: "Not covered", color: "muted" },
  expired: { label: "Not covered", color: "muted" },
  cancelled: { label: "Cancelled", color: "muted" },
  withdrawn: { label: "Withdrawn", color: "muted" },
  resolved: { label: "Covered", color: "success" },
} as const;
