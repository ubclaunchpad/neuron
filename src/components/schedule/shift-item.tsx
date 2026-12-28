"use client";

import { SchedulePageContext } from "@/components/schedule/schedule-page-context";
import {
  ScheduleItemRow,
  ScheduleItemRowAccent,
  ScheduleItemRowActions,
  ScheduleItemRowBody,
  ScheduleItemRowContent,
  ScheduleItemRowDescription,
  ScheduleItemRowTime,
  ScheduleItemRowTitle,
} from "@/components/ui/schedule-item-row";
import type { ListShift } from "@/models/shift";
import { useDisplayTimeZone } from "@/providers/client-time-zone-provider";
import { useContext } from "react";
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
  const timeZone = useDisplayTimeZone();
  const schedulePage = useContext(SchedulePageContext);
  if (shift.canceled) return null;
  const title = shift.className;
  const handleOpen = onOpen ?? schedulePage?.openAsideFor ?? (() => {});
  const isSelected = schedulePage
    ? schedulePage.selectedShiftId === shift.id
    : undefined;

  return (
    <ScheduleItemRow
      selected={isSelected}
      openLabel={`Open ${title}`}
      onOpen={() => handleOpen(shift.id)}
      className={className}
    >
      <ScheduleItemRowBody>
        <ScheduleItemRowAccent seed={shift.className} />
        <ScheduleItemRowTime
          startAt={shift.startAt}
          endAt={shift.endAt}
          timeZone={timeZone}
        />
        <ScheduleItemRowContent>
          <ScheduleItemRowTitle>{title}</ScheduleItemRowTitle>
          <ScheduleItemRowDescription>
            {shift.classDescription}
          </ScheduleItemRowDescription>
        </ScheduleItemRowContent>
      </ScheduleItemRowBody>

      <ScheduleItemRowActions>
        <WithPermission permissions={{ permission: { shifts: ["check-in"] } }}>
          <CheckInButton shift={shift} />
        </WithPermission>
      </ScheduleItemRowActions>
    </ScheduleItemRow>
  );
}
