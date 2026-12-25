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
import type { ShiftImpact } from "@/models/api/schedule";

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
                `Schedule changes start on ${impact.effectiveFrom}. `}
              Times are local to Vancouver. Started shifts stay unchanged.
              Cancelled shifts leave the schedule. Affected staff receive email
              for visible schedules. Holiday edits apply immediately. Removing a
              holiday won’t restore shifts.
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
          <div className="max-h-60 space-y-3 overflow-auto text-sm">
            <ShiftDates label="Cancel" dates={impact.cancel} />
            <ShiftDates label="Create" dates={impact.create} />
            {!!impact.skipped.length && (
              <ShiftDates label="Keep cancelled" dates={impact.skipped} />
            )}
          </div>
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

function ShiftDates({ label, dates }: { label: string; dates: string[] }) {
  return (
    <div>
      <strong>
        {label} {dates.length} {dates.length === 1 ? "shift" : "shifts"}
      </strong>
      {dates.length > 0 && (
        <p>
          {[...dates].sort().map((date, index) => (
            <span className="block" key={index}>
              {date}
            </span>
          ))}
        </p>
      )}
    </div>
  );
}
