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
        "flex w-full items-center border-t px-9 **:rounded-none!",
        className,
      )}
      {...props}
    />
  );
}

export function FullCalendarControls() {
  const { controller } = useFullCalendarContext();
  const buttons = controller.getButtonState();

  return (
    <ButtonGroup>
      <Button
        variant="ghost"
        onClick={() => controller.today()}
        disabled={buttons.today.isDisabled}
        aria-label={buttons.today.hint || "Today"}
      >
        Today
      </Button>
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
    </ButtonGroup>
  );
}
