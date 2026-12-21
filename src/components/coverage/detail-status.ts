import type { ShiftCoverageSummary } from "@/models/shift";

// Only open requests can expire. Completed handoffs keep their outcome.
export function coveragePhase(
  status: ShiftCoverageSummary["status"],
  started: boolean,
  cancelled: boolean,
  hasReplacement = true,
) {
  if (status === "withdrawn") return status;
  if (status === "resolved") return hasReplacement ? "resolved" : "missing";
  if (cancelled) return "cancelled";
  if (status === "closed") return started ? "expired" : "closed";
  return started ? "expired" : "open";
}

export type CoveragePhase = ReturnType<typeof coveragePhase>;

export const coverageBadges = {
  open: { label: "Open", color: "info" },
  closed: { label: "Not covered", color: "muted" },
  missing: { label: "Not covered", color: "muted" },
  expired: { label: "Not covered", color: "muted" },
  cancelled: { label: "Cancelled", color: "muted" },
  withdrawn: { label: "Withdrawn", color: "muted" },
  resolved: { label: "Covered", color: "success" },
} as const;
