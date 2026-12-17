"use client";

import { Button } from "@/components/ui/button";
import { SchedulePageContext } from "@/components/schedule/schedule-page-context";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemTitle,
} from "@/components/ui/item";
import { TypographyRegBold, TypographySmall } from "@/components/ui/typography";
import { formatDuration, formatTime } from "@/lib/date-format";
import { cn } from "@/lib/utils";
import type { ListShift } from "@/models/shift";
import { createPrng } from "@/utils/prngUtils";
import { useContext, useMemo } from "react";
import { backgroundColors } from "../ui/avatar";
import { WithPermission } from "../utils/with-permission";
import { CheckInButton } from "./check-in-button";

export function ShiftItem({
  shift,
  className,
  onOpen,
}: {
  shift: ListShift;
  className?: string;
  /** called when the item is clicked. defaults to opening the schedule-page aside */
  onOpen?: (shiftId: string) => void;
}) {
  const schedulePage = useContext(SchedulePageContext);
  const handleOpen = onOpen ?? schedulePage?.openAsideFor ?? (() => {});
  const isSelected = schedulePage?.selectedShiftId === shift.id;

  const { startAt, endAt } = shift;

  const color = useMemo(() => {
    const prng = createPrng(shift.className);
    return prng.shuffle(backgroundColors)[0]!;
  }, [shift.className]);

  return (
    <Item
      size="sm"
      className={cn(
        "gap-8 relative shadow-xs has-[button[data-overlay]:hover]:bg-accent",
        isSelected && "border-primary ring-1 ring-primary",
        className,
      )}
    >
      {/* Button that covers the entire card */}
      <button
        type="button"
        data-overlay
        aria-label={`Open ${shift.className}`}
        aria-pressed={isSelected}
        className="absolute inset-0 z-0 cursor-pointer"
        onClick={() => handleOpen(shift.id)}
      ></button>

      <ItemContent className="flex-row gap-4">
        <div
          style={{ "--avatar-bg": color } as React.CSSProperties}
          className={cn(
            "w-1.5 self-stretch translate-0 shrink-0 rounded bg-primary",
            "bg-(--avatar-bg)",
          )}
        />
        <ItemContent className="flex-0 min-w-max">
          <TypographyRegBold className="text-sm font-semibold">
            {formatTime(startAt)}
          </TypographyRegBold>
          <TypographySmall className="text-muted-foreground">
            {formatDuration(startAt, endAt)}
          </TypographySmall>
        </ItemContent>
        <ItemContent className="flex-1!">
          <ItemTitle className="truncate block w-full max-w-full">
            {shift.className}
          </ItemTitle>
          <ItemDescription className="text-xs line-clamp-1">
            {shift.classDescription}
          </ItemDescription>
        </ItemContent>
      </ItemContent>
      <ItemActions className="ml-auto gap-2">
        <WithPermission permissions={{ permission: { shifts: ["check-in"] } }}>
          <CheckInButton shift={shift} />
        </WithPermission>
      </ItemActions>
    </Item>
  );
}
