"use client";

import { HolidaysFieldSet } from "@/components/classes/holidays-field-set";
import { useTermForm } from "../term-form-provider";

export function TermHolidaysSection() {
  const { form } = useTermForm();

  return (
    <HolidaysFieldSet
      control={form.control}
      description="All schedules skip these dates. Saving cancels affected future shifts and sends notices. Removing a holiday won’t restore shifts."
    />
  );
}
