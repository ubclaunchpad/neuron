"use client";

import { useEffect, useRef, useState } from "react";
import NiceModal, { useModal } from "@ebay/nice-modal-react";
import { Plus } from "lucide-react";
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
import { timeZoneSuffix } from "@/lib/time-zone";
import type { ListCoverageRequestBase } from "@/models/coverage";
import { useDisplayTimeZone } from "@/providers/client-time-zone-provider";
import { clientApi } from "@/trpc/client";
import { useCurrentTime } from "@/hooks/use-current-time";
import { coveragePhase } from "../detail-status";
import { isUnavailable } from "@/components/aside";
import { getUserFacingErrorMessage } from "@/trpc/error-message";

export type CoverageToTake = Pick<
  ListCoverageRequestBase,
  "id" | "status" | "shift" | "requesterCheckedIn" | "hasScheduleConflict"
>;

// Own the dialog outside the row/aside so a refresh cannot silently unmount it.
export const TakeShiftModal = NiceModal.create(
  ({ item }: { item: CoverageToTake }) => {
    const modal = useModal();
    const timeZone = useDisplayTimeZone();
    const dismissed = useRef(false);
    // The shift can move while this is open. They agreed to the time they saw.
    const [agreedTime, setAgreedTime] = useState<string>();
    const [committed, setCommitted] = useState(false);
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
    const shiftTime = `${shift.startAt.toString()}/${shift.endAt.toString()}`;
    const available = agreedTime === shiftTime;
    const hasConflict = Boolean(request.hasScheduleConflict);
    const unavailable =
      isUnavailable(error?.data?.code) ||
      hasConflict ||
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
            dismissed.current = true;
            void modal.hide();
            void refresh();
          }
        },
        onSuccess: () => {
          dismissed.current = true;
          toast.success("Shift covered");
          void modal.hide();
          void refresh();
        },
      });

    useEffect(() => {
      if (!unavailable || isPending || !modal.visible || dismissed.current)
        return;
      dismissed.current = true;
      toast.info(
        error
          ? getUserFacingErrorMessage(error)
          : hasConflict
            ? "This shift overlaps with another shift on your schedule."
            : "This shift is no longer available.",
      );
      void modal.hide();
      void refresh();
    }, [unavailable, isPending, modal, refresh, error, hasConflict]);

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
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cover this shift?</AlertDialogTitle>
            <AlertDialogDescription>
              <span className="block font-medium text-foreground">
                {shift.class.name}
              </span>
              {formatWeekdayDate(shift.startAt, { timeZone })} ·{" "}
              {formatTimeRange(shift.startAt, shift.endAt, { timeZone })}
              {timeZoneSuffix(timeZone)}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <label className="flex items-start gap-3 text-sm">
            <Checkbox
              className="mt-0.5"
              required
              checked={available}
              onCheckedChange={(checked) =>
                setAgreedTime(checked ? shiftTime : undefined)
              }
              disabled={isPending}
            />
            I can attend the entire shift and will check in.
          </label>
          <label className="flex items-start gap-3 text-sm">
            <Checkbox
              className="mt-0.5"
              required
              checked={committed}
              onCheckedChange={setCommitted}
              disabled={isPending}
            />
            I understand that once I take this shift, I can’t give it back or
            request coverage for it.
          </label>
          {error && (
            <p role="alert" className="text-sm">
              Couldn’t refresh this request. Try again before taking the shift.
            </p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isPending}>Cancel</AlertDialogCancel>
            {error ? (
              <Button size="sm" onClick={() => void refetch()}>
                Try again
              </Button>
            ) : (
              <Button
                size="sm"
                disabled={loading || unavailable || !available || !committed}
                pending={isPending}
                onClick={() =>
                  fillCoverageRequest({
                    coverageRequestId: item.id,
                    startAt: shift.startAt,
                    endAt: shift.endAt,
                  })
                }
              >
                <Plus aria-hidden />
                {isPending ? "Covering…" : "Cover"}
              </Button>
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    );
  },
);
