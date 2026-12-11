"use client";

import { Button } from "@/components/ui/button";
import { formatWeekday } from "@/lib/date-format";
import { cn } from "@/lib/utils";
import type { Temporal } from "@/lib/temporal";
import { FIRST_DAY_OF_WEEK } from "./constants";
import { useFullCalendarContext } from "./fullcalendar-context";

export function DayViewHeader({
  currentDate,
  showDate = true,
}: {
  currentDate: Temporal.PlainDate;
  showDate?: boolean;
}) {
  const { controller } = useFullCalendarContext();

  const firstDay =
    controller.view?.calendar.getOption("firstDay") ?? FIRST_DAY_OF_WEEK;
  const offset = (currentDate.dayOfWeek - firstDay + 7) % 7;
  const weekStart = currentDate.subtract({ days: offset });

  return (
    <div className="sticky flex w-full justify-between">
      {Array.from({ length: 7 }, (_, i) => {
        const curDate = weekStart.add({ days: i });
        const isSelected = curDate.equals(currentDate);

        return (
          <Button
            key={curDate.toString()}
            variant="ghost"
            aria-label={formatWeekday(curDate, "long")}
            aria-pressed={isSelected}
            onClick={() => controller.gotoDate(curDate.toString())}
            className={cn(
              "relative block h-[unset]! flex-1 rounded-none p-2! pt-3! text-center transition-none",
              isSelected &&
                "after:pointer-events-none after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:bg-primary after:content-['']",
            )}
          >
            {showDate && (
              <div
                className={cn(
                  "font-display text-lg font-normal",
                  isSelected && "font-bold text-primary",
                )}
              >
                {curDate.day}
              </div>
            )}
            <div
              className={cn(
                "font-normal",
                isSelected && "font-bold text-primary",
              )}
            >
              {formatWeekday(curDate, "short")}
            </div>
          </Button>
        );
      })}
    </div>
  );
}
