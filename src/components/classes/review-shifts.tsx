"use client";

import NiceModal, { useModal } from "@ebay/nice-modal-react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
} from "@/components/ui/alert-dialog";
import { formatDate, formatWeekday } from "@/lib/date-format";
import { formatTimeRange } from "@/lib/schedule-fmt";
import { Temporal } from "@/lib/temporal";
import { timeZoneLabel } from "@/lib/time-zone";
import type { ShiftImpact } from "@/models/api/schedule";

function reviewDate(date: string) {
  const day = Temporal.PlainDate.from(date);
  return `${formatWeekday(day, "long")}, ${formatDate(day)}`;
}

// e.g. "2027-01-05 · 13:00–14:30 America/Vancouver · Math · 1 open coverage request"
const MEETING = /^(\d{4}-\d{2}-\d{2}) · (\d{2}:\d{2})–(\d{2}:\d{2}) (\S+) · /;

/** The zones of every reviewed meeting. Classes can mix schedules from several. */
function meetingTimeZones(impact: ShiftImpact) {
  return new Set(
    [...impact.cancel, ...impact.create, ...impact.skipped].flatMap(
      (meeting) => MEETING.exec(meeting)?.[4] ?? [],
    ),
  );
}

// Keep the server's sortable review strings intact for the save-time comparison.
// Format only their prefix, leaving class names and activity counts untouched.
// The zone is named per meeting only when the review mixes zones.
function reviewMeeting(meeting: string, showTimeZone: boolean) {
  return meeting.replace(
    MEETING,
    (_, date: string, start: string, end: string, timeZone: string) =>
      `${reviewDate(date)} · ${formatTimeRange(start, end)}${showTimeZone ? ` ${timeZoneLabel(timeZone)}` : ""} · `,
  );
}

export const ReviewShifts = NiceModal.create(
  ({ impact, publish }: { impact: ShiftImpact; publish?: boolean }) => {
    const modal = useModal();
    const timeZones = [...meetingTimeZones(impact)];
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
            <AlertDialogTitle>Review shift changes</AlertDialogTitle>
            <AlertDialogDescription>
              {impact.effectiveFrom &&
                `Schedule changes start on ${reviewDate(impact.effectiveFrom)}. `}
              {timeZones.length === 1 &&
                `Times are in ${timeZoneLabel(timeZones[0]!)}. `}
              Started shifts stay unchanged. Cancelled shifts leave the
              schedule. Holiday edits apply immediately. Removing a holiday
              won’t restore shifts.
              {!!(impact.cancel.length || impact.create.length) &&
                " Affected volunteers and instructors receive email for visible schedules."}
              {!!impact.activity?.length && (
                <strong className="mt-2 block">
                  Saving cancels open and filled coverage on these shifts. Both
                  the requester and covering volunteer are notified for visible
                  schedules. Attendance stays on the original shift. Neither
                  coverage nor attendance transfers to a new shift.
                </strong>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <ShiftReviewSummary impact={impact} />
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => finish(false)}>
              Back to editing
            </AlertDialogCancel>
            <AlertDialogAction onClick={() => finish(true)}>
              {publish ? "Save & publish" : "Save changes"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    );
  },
);

export function ShiftReviewSummary({ impact }: { impact: ShiftImpact }) {
  const mixed = meetingTimeZones(impact).size > 1;
  return (
    <div className="max-h-60 space-y-3 overflow-auto text-sm">
      {!impact.cancel.length && !impact.create.length && (
        <p>No shifts will be created or cancelled.</p>
      )}
      <ShiftDates label="Cancel" dates={impact.cancel} mixed={mixed} />
      <ShiftDates label="Create" dates={impact.create} mixed={mixed} />
      <ShiftDates label="Keep cancelled" dates={impact.skipped} mixed={mixed} />
    </div>
  );
}

function ShiftDates({
  label,
  dates,
  mixed,
}: {
  label: string;
  dates: string[];
  mixed: boolean;
}) {
  if (!dates.length) return null;
  return (
    <div>
      <strong>
        {label} {dates.length} {dates.length === 1 ? "shift" : "shifts"}
      </strong>
      <p>
        {[...dates].sort().map((date, index) => (
          <span className="block" key={index}>
            {reviewMeeting(date, mixed)}
          </span>
        ))}
      </p>
    </div>
  );
}
