"use client";

import { formatWeekday } from "@/lib/date-format";
import { cn } from "@/lib/utils";
import type { Temporal } from "@/lib/temporal";
import { FIRST_DAY_OF_WEEK } from "./constants";
import { useFullCalendarContext } from "./fullcalendar-context";

export function DayViewHeader({
  currentDate,
}: {
  currentDate: Temporal.PlainDate;
}) {
  const { controller } = useFullCalendarContext();

  const offset = (currentDate.dayOfWeek - FIRST_DAY_OF_WEEK + 7) % 7;
  const weekStart = currentDate.subtract({ days: offset });

  return (
    <div className="sticky flex w-full justify-between">
      {Array.from({ length: 7 }, (_, i) => {
        const curDate = weekStart.add({ days: i });
        const isSelected = curDate.equals(currentDate);

        return (
          <button
            key={curDate.toString()}
            type="button"
            aria-current={isSelected ? "date" : undefined}
            onClick={() => controller.gotoDate(curDate.toString())}
            className={cn(
              "relative block flex-1 cursor-pointer p-2 pt-3 text-center text-sm outline-none hover:bg-accent hover:text-accent-foreground focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring/50",
              isSelected &&
                "after:pointer-events-none after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:bg-primary after:content-['']",
            )}
          >
            <div
              className={cn(
                "font-display text-lg leading-tight font-medium text-foreground",
                isSelected && "font-semibold text-primary",
              )}
            >
              {curDate.day}
            </div>
            <div
              className={cn(
                "text-sm font-medium text-muted-foreground",
                isSelected && "text-primary",
              )}
            >
              {formatWeekday(curDate, "short")}
            </div>
          </button>
        );
      })}
    </div>
  );
}
