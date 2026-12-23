"use client";

import { Button } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import { cn } from "@/lib/utils";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { ComponentProps } from "react";
import { useFullCalendarContext } from "./fullcalendar-context";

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

/** `onToday` owns the date selection, so it replaces `controller.today()`. */
export function FullCalendarControls({ onToday }: { onToday: () => void }) {
  const { controller } = useFullCalendarContext();
  const buttons = controller.getButtonState();

  return (
    <div className="flex items-center gap-2">
      <ButtonGroup>
        <Button
          variant="outline"
          size="icon-sm"
          onClick={() => controller.prev()}
          disabled={buttons.prev.isDisabled}
          aria-label={buttons.prev.hint || "Previous"}
        >
          <ChevronLeft />
        </Button>
        <Button
          variant="outline"
          size="icon-sm"
          onClick={() => controller.next()}
          disabled={buttons.next.isDisabled}
          aria-label={buttons.next.hint || "Next"}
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
