"use client";

import { HolidaysFieldSet } from "@/components/classes/holidays-field-set";
import { useWatch } from "react-hook-form";
import type { ScheduleFormControl } from "../schema";

export function ScheduleHolidaysSection({
  control,
  today,
  disabled,
}: {
  control: ScheduleFormControl;
  today?: Date;
  disabled?: boolean;
}) {
  const count = useWatch({
    control,
    name: "holidays",
    compute: (holidays) => holidays?.length ?? 0,
  });
  return (
    <HolidaysFieldSet
      control={control}
      legendVariant="label"
      today={today}
      disabled={disabled}
      description={
        disabled && !count
          ? "This schedule has no holidays of its own. Term holidays still apply."
          : "Only this schedule skips these dates. Term holidays still apply."
      }
    />
  );
}
