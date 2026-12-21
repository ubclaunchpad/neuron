"use client";

import { useState } from "react";
import NiceModal, { useModal } from "@ebay/nice-modal-react";
import { toast } from "sonner";
import { useRefreshShiftDetails } from "@/components/schedule/use-refresh-shift-details";
import { Checkbox } from "@/components/ui/checkbox";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { formatWeekdayDate, formatTimeRange } from "@/lib/date-format";
import type { ListCoverageRequestBase } from "@/models/coverage";
import { clientApi } from "@/trpc/client";
import { useCurrentTime } from "@/hooks/use-current-time";
import { coveragePhase } from "../detail-status";
import { isUnavailable } from "@/components/aside";

export type CoverageToTake = Pick<
  ListCoverageRequestBase,
  "id" | "status" | "shift" | "requesterCheckedIn"
>;

// Own the dialog outside the row/aside so a refresh cannot silently unmount it.
export const TakeShiftModal = NiceModal.create(
  ({
    item,
    returnFocus,
  }: {
    item: CoverageToTake;
    returnFocus: () => HTMLElement | null;
  }) => {
    const modal = useModal();
    const [available, setAvailable] = useState(false);
    const [committed, setCommitted] = useState(false);
    const [conflict, setConflict] = useState(false);
    const refresh = useRefreshShiftDetails();
    const now = useCurrentTime();
    const {
      data,
      error,
      isPending: loading,
      refetch,
    } = clientApi.coverage.byId.useQuery(
      { coverageRequestId: item.id },
      { enabled: modal.visible, retry: false, meta: { suppressToast: true } },
    );
    const request = data ?? item;
    const { shift } = request;
    const unavailable =
      conflict ||
      isUnavailable(error?.data?.code) ||
      coveragePhase(
        request.status,
        now.epochMilliseconds >= shift.startAt.epochMilliseconds,
        !!shift.canceled,
        true,
        request.requesterCheckedIn,
      ) !== "open";
    const { mutate: fillCoverageRequest, isPending } =
      clientApi.coverage.fillCoverageRequest.useMutation({
        onError: (error) => {
          if (
            ["BAD_REQUEST", "NOT_FOUND", "CONFLICT", "FORBIDDEN"].includes(
              error.data?.code ?? "",
            )
          ) {
            setConflict(true);
            void refresh();
          }
        },
        onSuccess: () => {
          toast.success("Shift taken");
          void modal.hide();
          void refresh();
        },
      });

    return (
      <AlertDialog
        open={modal.visible}
        onOpenChange={(open) => {
          if (!open && !isPending) void modal.hide();
        }}
        onOpenChangeComplete={(open) => {
          if (!open) modal.remove();
        }}
      >
        <AlertDialogContent finalFocus={returnFocus}>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {unavailable
                ? "This shift is no longer available"
                : "Are you sure you want to take this shift?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {shift.class.name} · {formatWeekdayDate(shift.startAt)} ·{" "}
              {formatTimeRange(shift.startAt, shift.endAt)}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {unavailable ? (
            <p role="status" className="text-sm">
              The request changed while you were viewing it. You haven’t taken
              this shift.
            </p>
          ) : (
            <>
              <label className="flex items-start gap-3 text-sm">
                <Checkbox
                  required
                  checked={available}
                  onCheckedChange={setAvailable}
                  disabled={isPending}
                />
                I can attend the entire shift and will check in.
              </label>
              <label className="flex items-start gap-3 text-sm">
                <Checkbox
                  required
                  checked={committed}
                  onCheckedChange={setCommitted}
                  disabled={isPending}
                />
                I understand that once I take this shift, I can’t give it back
                or request coverage for it.
              </label>
              {error && (
                <p role="alert" className="text-sm">
                  Couldn’t refresh this request. Try again before taking the
                  shift.
                </p>
              )}
            </>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isPending}>
              {unavailable ? "Close" : "Cancel"}
            </AlertDialogCancel>
            {!unavailable &&
              (error ? (
                <Button variant="outline" onClick={() => void refetch()}>
                  Try again
                </Button>
              ) : (
                <Button
                  disabled={loading || !available || !committed}
                  pending={isPending}
                  onClick={() =>
                    fillCoverageRequest({ coverageRequestId: item.id })
                  }
                >
                  Take shift
                </Button>
              ))}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    );
  },
);
