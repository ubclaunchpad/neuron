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
        "flex w-full flex-wrap items-center border-t px-(--page-gutter) **:rounded-none!",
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
    <ButtonGroup>
      <Button
        variant="ghost"
        onClick={() => controller.prev()}
        disabled={buttons.prev.isDisabled}
        aria-label={buttons.prev.hint || "Previous"}
      >
        <ChevronLeft />
      </Button>
      <Button
        variant="ghost"
        onClick={() => controller.next()}
        disabled={buttons.next.isDisabled}
        aria-label={buttons.next.hint || "Next"}
      >
        <ChevronRight />
      </Button>
      <Button variant="ghost" onClick={onToday}>
        Today
      </Button>
    </ButtonGroup>
  );
}
