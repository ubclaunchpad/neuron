"use client";

import NiceModal, { useModal } from "@ebay/nice-modal-react";
import { TriangleAlert } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogFooter,
} from "@/components/ui/alert-dialog";
import { formatTimeRange, joinWithSeparators } from "@/lib/schedule-fmt";
import { timeZoneLabel } from "@/lib/time-zone";
import type { ShiftChange, ShiftImpact } from "@/models/api/schedule";
import { groupBy } from "@/utils/arrayUtils";
import { dayLabel, monthDay } from "./day-labels";

const list = (items: string[]) =>
  joinWithSeparators([...new Set(items)], { sep: ", ", final: " and " });
const shiftCount = (n: number) => `${n} ${n === 1 ? "shift" : "shifts"}`;

/** e.g. "8 shifts will move to 9–10AM, Jan 25 to Mar 22" */
export function describeShiftChange({ kind, time, shifts }: ShiftChange) {
  // One holiday can cancel several shifts of a class on the same day.
  const days = [...new Set(shifts.map(({ date }) => date))];
  const [first, last] = [days[0]!, days.at(-1)!];
  const verb = {
    move: `will move${time ? ` to ${formatTimeRange(time.start, time.end)}` : ""}`,
    cancel: "will be cancelled",
    create: "will be added",
  }[kind];
  if (shifts.length === 1) return `${dayLabel(first)} ${verb}`;
  if (days.length === 1)
    return `${shiftCount(shifts.length)} on ${dayLabel(first)} ${verb}`;
  return `${shiftCount(shifts.length)} ${verb}, ${monthDay(first)} ${days.length === 2 ? "and" : "to"} ${monthDay(last)}`;
}

/** Whose accepted coverage a change affects, and what happens to it. */
export function describeCoverage({ kind, shifts }: ShiftChange) {
  const covered = groupBy(
    shifts.flatMap(({ date, coveredBy }) =>
      coveredBy.map((name) => ({ name, date })),
    ),
    ({ name }) => name,
  );
  if (!covered.size) return undefined;
  const people = [...covered].map(
    ([name, dates]) =>
      `${name} is covering ${list(dates.map(({ date }) => monthDay(date)))}.`,
  );
  return [
    ...people,
    kind === "cancel"
      ? "That coverage is cancelled too."
      : "They stay on at the new time. Check that they can still make it.",
  ].join(" ");
}

/** What happens to open requests and early check-ins. Moved requests stay open. */
function describeActivity({ kind, shifts }: ShiftChange) {
  const cancelled = kind === "cancel";
  const requested = shifts.filter((s) => cancelled && s.openRequests);
  const attended = shifts.filter((s) => s.attendance);
  const requests = requested.reduce((n, s) => n + s.openRequests, 0);
  return [
    requests > 0 &&
      `The coverage ${requests === 1 ? "request" : "requests"} for ${list(requested.map((s) => monthDay(s.date)))} ${requests === 1 ? "closes" : "close"}.`,
    attended.length > 0 &&
      `Check-ins for ${list(attended.map((s) => monthDay(s.date)))} ${cancelled ? "stay on record" : "carry over to the new time"}.`,
  ]
    .filter(Boolean)
    .join(" ");
}

function reviewTitle(changes: ShiftChange[]) {
  const kinds = new Set(changes.map(({ kind }) => kind));
  const count = changes.reduce((n, { shifts }) => n + shifts.length, 0);
  const verb =
    kinds.size > 1
      ? "Change"
      : { move: "Move", cancel: "Cancel", create: "Add" }[changes[0]!.kind];
  return `${verb} ${shiftCount(count)}?`;
}

/** One confirmation of what a save does to shifts. Resolves to true to save. */
export const ReviewShifts = NiceModal.create(
  ({ impact, publish }: { impact: ShiftImpact; publish?: boolean }) => {
    const modal = useModal();
    const finish = (confirmed: boolean) => {
      modal.resolve(confirmed);
      void modal.hide();
    };
    return (
      <AlertDialog
        open={modal.visible}
        onOpenChange={(open) => {
          if (!open) finish(false);
        }}
        onOpenChangeComplete={(open) => {
          if (!open) modal.remove();
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{reviewTitle(impact.changes)}</AlertDialogTitle>
          </AlertDialogHeader>
          <AlertDialogDescription render={<div />}>
            <ShiftReviewSummary impact={impact} />
          </AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => finish(false)}>
              Back to editing
            </AlertDialogCancel>
            <AlertDialogAction onClick={() => finish(true)}>
              {publish ? "Save & publish" : "Save"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    );
  },
);

export function ShiftReviewSummary({ impact }: { impact: ShiftImpact }) {
  // Term holidays list classes without times, so they have no zone to name.
  const zones = [
    ...new Set(impact.changes.flatMap(({ timeZone }) => timeZone ?? [])),
  ];
  const groups = groupBy(impact.changes, ({ label, timeZone }) =>
    // Schedules from several zones each name their own.
    zones.length > 1 && timeZone
      ? `${label} ${timeZoneLabel(timeZone)}`
      : label,
  );
  const notes = [
    zones.length === 1 && `Times are in ${timeZoneLabel(zones[0]!)}.`,
    impact.notifies &&
      "The instructors and volunteers on these shifts get an email.",
    impact.changes.some(({ kind }) => kind === "cancel") &&
      "Cancelled shifts can’t be restored.",
  ].filter(Boolean);
  return (
    <div className="flex flex-col gap-5 text-sm text-foreground">
      <div className="flex max-h-96 flex-col gap-5 overflow-y-auto">
        {[...groups].map(([label, changes]) => (
          <section key={label} className="flex flex-col gap-2">
            <h3 className="text-muted-foreground">{label}</h3>
            {changes.map((change, index) => (
              <ReviewedChange key={index} change={change} />
            ))}
          </section>
        ))}
      </div>
      {notes.length > 0 && (
        <p className="text-muted-foreground">{notes.join(" ")}</p>
      )}
    </div>
  );
}

function ReviewedChange({ change }: { change: ShiftChange }) {
  const coverage = describeCoverage(change);
  const activity = describeActivity(change);
  return (
    <>
      {coverage && (
        <Alert
          variant={change.kind === "cancel" ? "destructive-soft" : "default"}
        >
          <TriangleAlert />
          <AlertDescription>{coverage}</AlertDescription>
        </Alert>
      )}
      <p className="font-medium">{describeShiftChange(change)}</p>
      {activity && <p className="text-muted-foreground">{activity}</p>}
    </>
  );
}
