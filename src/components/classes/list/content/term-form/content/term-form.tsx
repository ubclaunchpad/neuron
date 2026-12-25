"use client";

import { FormDateInputField } from "@/components/form/FormDatePicker";
import { FormInputField } from "@/components/form/FormInput";
import { FieldGroup, FieldSeparator } from "@/components/ui/field";
import { getUpcomingSemester } from "@/utils/miscUtils";
import { Temporal } from "@/lib/temporal";
import { useTermForm } from "../term-form-provider";
import { TermDangerZone } from "./term-danger-zone";
import { TermHolidaysSection } from "./term-holidays-section";
import type { Term } from "@/models/term";

export function TermForm({
  termData,
  onDeleted,
}: {
  termData?: Term;
  onDeleted?: () => Promise<unknown>;
}) {
  const { form, editing, termId } = useTermForm();

  return (
    <FieldGroup>
      <FormInputField
        control={form.control}
        name="name"
        label="Name"
        placeholder={`e.g. ${getUpcomingSemester()} ${Temporal.Now.plainDateISO().year}`}
        required
      />

      {termData?.hasPublishedClasses && (
        <p className="text-sm text-muted-foreground">
          Published classes fix these term dates. To change when a class runs,
          edit its schedules.
        </p>
      )}
      <div className="grid gap-x-4 gap-y-5 sm:grid-cols-2">
        <FormDateInputField
          control={form.control}
          disabled={termData?.hasPublishedClasses}
          name="startDate"
          label="Start date"
          required
        />

        <FormDateInputField
          control={form.control}
          disabled={termData?.hasPublishedClasses}
          name="endDate"
          label="End date"
          required
        />
      </div>

      <FieldSeparator />

      <TermHolidaysSection />

      {!termData?.hasPublishedClasses &&
        editing &&
        termId !== undefined &&
        termData !== undefined && (
          <TermDangerZone
            termId={termId}
            termData={termData}
            onDeleted={onDeleted}
          />
        )}
    </FieldGroup>
  );
}
