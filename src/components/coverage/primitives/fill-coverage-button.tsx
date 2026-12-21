"use client";
import { toast } from "sonner";

import type * as React from "react";
import { useRefreshShiftDetails } from "@/components/schedule/use-refresh-shift-details";
import { useState } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import {
  AlertDialog,
  AlertDialogTrigger,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
} from "@/components/ui/alert-dialog";
import { formatWeekdayDate, formatTimeRange } from "@/lib/date-format";

import { Button } from "@/components/ui/button";
import { CoverageStatus } from "@/models/api/coverage";
import type { CoverageListItem } from "@/components/coverage/list/coverage-page-context";
import { clientApi } from "@/trpc/client";

export function FillCoverageButton({
  item,
  className,
  variant = "default",
  children = "Take Shift",
}: {
  item: Pick<
    CoverageListItem,
    "id" | "status" | "shift" | "requesterCheckedIn"
  >;
  className?: string;
  variant?: React.ComponentProps<typeof Button>["variant"];
  children?: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [available, setAvailable] = useState(false);
  const [committed, setCommitted] = useState(false);
  const { shift } = item;
  const refresh = useRefreshShiftDetails();
  const { mutate: fillCoverageRequest, isPending } =
    clientApi.coverage.fillCoverageRequest.useMutation({
      onError: (error) => {
        const code = error.data?.code;
        if (
          code === "BAD_REQUEST" ||
          code === "NOT_FOUND" ||
          code === "CONFLICT" ||
          code === "FORBIDDEN"
        ) {
          setOpen(false);
          void refresh();
        }
      },
      onSuccess: () => {
        setOpen(false);
        toast.success("Shift taken");
        void refresh();
      },
    });

  if (
    item.status !== CoverageStatus.open ||
    item.shift.canceled ||
    item.requesterCheckedIn
  ) {
    return null;
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (isPending) return;
        if (next) {
          setAvailable(false);
          setCommitted(false);
        }
        setOpen(next);
      }}
    >
      <AlertDialogTrigger
        render={<Button variant={variant} className={className} />}
      >
        {children}
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            Are you sure you want to take this shift?
          </AlertDialogTitle>
          <AlertDialogDescription>
            {shift.class.name} · {formatWeekdayDate(shift.startAt)} ·{" "}
            {formatTimeRange(shift.startAt, shift.endAt)}
          </AlertDialogDescription>
        </AlertDialogHeader>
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
          I understand that once I take this shift, I can’t give it back or
          request coverage for it.
        </label>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isPending}>Cancel</AlertDialogCancel>
          <Button
            disabled={!available || !committed}
            pending={isPending}
            onClick={() => fillCoverageRequest({ coverageRequestId: item.id })}
          >
            Take shift
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
