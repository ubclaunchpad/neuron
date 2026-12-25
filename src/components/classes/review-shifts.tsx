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
import type { ShiftImpact } from "@/models/api/schedule";

function reviewDate(date: string) {
  const day = Temporal.PlainDate.from(date);
  return `${formatWeekday(day, "long")}, ${formatDate(day)}`;
}

// Keep the server's sortable review strings intact for the save-time comparison.
// Format only their prefix, leaving class names and activity counts untouched.
function reviewMeeting(meeting: string) {
  return meeting.replace(
    /^(\d{4}-\d{2}-\d{2}) · (\d{2}:\d{2})–(\d{2}:\d{2}) · /,
    (_, date: string, start: string, end: string) =>
      `${reviewDate(date)} · ${formatTimeRange(start, end)} · `,
  );
}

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
            <AlertDialogTitle>Review shift changes</AlertDialogTitle>
            <AlertDialogDescription>
              {impact.effectiveFrom &&
                `Schedule changes start on ${reviewDate(impact.effectiveFrom)}. `}
              Times are local to Vancouver. Started shifts stay unchanged.
              Cancelled shifts leave the schedule. Holiday edits apply
              immediately. Removing a holiday won’t restore shifts.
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
  return (
    <div className="max-h-60 space-y-3 overflow-auto text-sm">
      {!impact.cancel.length && !impact.create.length && (
        <p>No shifts will be created or cancelled.</p>
      )}
      <ShiftDates label="Cancel" dates={impact.cancel} />
      <ShiftDates label="Create" dates={impact.create} />
      <ShiftDates label="Keep cancelled" dates={impact.skipped} />
    </div>
  );
}

function ShiftDates({ label, dates }: { label: string; dates: string[] }) {
  if (!dates.length) return null;
  return (
    <div>
      <strong>
        {label} {dates.length} {dates.length === 1 ? "shift" : "shifts"}
      </strong>
      <p>
        {[...dates].sort().map((date, index) => (
          <span className="block" key={index}>
            {reviewMeeting(date)}
          </span>
        ))}
      </p>
    </div>
  );
}
