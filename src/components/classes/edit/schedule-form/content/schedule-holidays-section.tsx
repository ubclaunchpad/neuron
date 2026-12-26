"use client";

import { HolidaysFieldSet } from "@/components/classes/holidays-field-set";
import type { ScheduleFormControl } from "../schema";

export function ScheduleHolidaysSection({
  control,
  published,
}: {
  control: ScheduleFormControl;
  published: boolean;
}) {
  return (
    <HolidaysFieldSet
      control={control}
      description={
        <>
          Only this schedule skips these dates. Term holidays still apply.
          {published &&
            " Saving the class cancels affected upcoming shifts and notifies volunteers. Removing a holiday won’t restore cancelled shifts."}
        </>
      }
    />
  );
}
