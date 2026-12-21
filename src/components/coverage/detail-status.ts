import type { ShiftCoverageSummary } from "@/models/shift";

// Only open requests can expire. Completed handoffs keep their outcome.
export function coveragePhase(
  status: ShiftCoverageSummary["status"],
  started: boolean,
  cancelled: boolean,
) {
  if (status !== "open") return status;
  if (cancelled) return "cancelled";
  return started ? "expired" : "open";
}

export type CoveragePhase = ReturnType<typeof coveragePhase>;

export const coverageBadges = {
  open: { label: "Open", color: "info" },
  expired: { label: "Not covered", color: "muted" },
  cancelled: { label: "Cancelled", color: "muted" },
  withdrawn: { label: "Withdrawn", color: "muted" },
  resolved: { label: "Fulfilled", color: "success" },
} as const;
