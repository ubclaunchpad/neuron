"use client";

import { Button } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import { cn } from "@/lib/utils";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { ComponentProps } from "react";

export function FullCalendarToolbar({
  className,
  ...props
}: ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "flex w-full flex-wrap items-center justify-between gap-2 px-(--page-gutter) pb-2.5",
        className,
      )}
      {...props}
    />
  );
}

export function FullCalendarControls({
  stepLabel,
  onStep,
  onToday,
}: {
  /** What one step covers, e.g. "month" or "3 days". */
  stepLabel: string;
  onStep: (direction: -1 | 1) => void;
  onToday: () => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <ButtonGroup>
        <Button
          variant="outline"
          size="icon-sm"
          onClick={() => onStep(-1)}
          aria-label={`Previous ${stepLabel}`}
        >
          <ChevronLeft />
        </Button>
        <Button
          variant="outline"
          size="icon-sm"
          onClick={() => onStep(1)}
          aria-label={`Next ${stepLabel}`}
        >
          <ChevronRight />
        </Button>
      </ButtonGroup>
      <Button variant="outline" size="sm" onClick={onToday}>
        Today
      </Button>
    </div>
  );
}
