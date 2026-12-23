import {
  diffArray,
  diffEntityArray,
  getFormValues,
  type DirtyFields,
} from "@/utils/formUtils";
import { useFormState } from "react-hook-form";
import { useCallback } from "react";
import type {
  ScheduleEditSchemaInput,
  ScheduleEditSchemaOutput,
} from "../schedule-form/schema";
import { useClassForm } from "../class-form-provider";
import type { ClassEditSchemaOutput, ClassFormValues } from "../schema";

export type ClassSubmit = (
  data: ClassFormValues,
  publish: boolean,
  dirty: boolean,
) => Promise<void>;

export function useClassFormSubmit({ onSubmit }: { onSubmit: ClassSubmit }) {
  const { form, initial, isEditing } = useClassForm();
  const { dirtyFields, isDirty } = useFormState({ control: form.control });

  const getUpdatedScheduleValues = useCallback(
    (
      values: ScheduleEditSchemaOutput,
      dirtyFields: DirtyFields<ScheduleEditSchemaOutput> | undefined,
      original: Pick<
        ScheduleEditSchemaInput,
        | "holidays"
        | "volunteers"
        | "instructors"
        | "effectiveStart"
        | "effectiveEnd"
      >,
    ) => {
      // The custom dates are compared with the saved ones below instead:
      // dirty tracking would send an unchanged unset date as null, which a
      // published class rejects as a recurrence change.
      const {
        id,
        volunteers,
        instructors,
        holidays,
        effectiveStart: _effectiveStart,
        effectiveEnd: _effectiveEnd,
        ...rest
      } = values;

      const { added: addedVolunteerUserIds, deleted: removedVolunteerUserIds } =
        diffArray(
          original.volunteers.map((v) => v.id),
          volunteers.map((v) => v.id),
        );
      const {
        added: addedInstructorUserIds,
        deleted: removedInstructorUserIds,
      } = diffArray(
        original.instructors.map((i) => i.id),
        instructors.map((i) => i.id),
      );

      const updatedValues = {
        id,
        addedVolunteerUserIds,
        removedVolunteerUserIds,
        addedInstructorUserIds,
        removedInstructorUserIds,
        ...getFormValues(rest, dirtyFields, isEditing),
      };

      // If any part of the rule is dirty, send the whole thing
      if (updatedValues.rule && Object.keys(updatedValues.rule).length > 0) {
        updatedValues.rule = values.rule;
      }

      // A cleared custom date is absent from the parsed values, so dirty
      // tracking alone would never send it; null tells the server to unset.
      const dateUpdates: Partial<
        Record<"effectiveStart" | "effectiveEnd", string | null>
      > = {};
      for (const key of ["effectiveStart", "effectiveEnd"] as const) {
        if ((values[key] ?? null) !== (original[key] ?? null)) {
          dateUpdates[key] = values[key] ?? null;
        }
      }

      const saved = original.holidays ?? [];
      const holidaysChanged =
        saved.length !== holidays.length ||
        holidays.some(
          (h, i) => h.from !== saved[i]?.from || h.to !== saved[i]?.to,
        );
      return {
        ...updatedValues,
        ...dateUpdates,
        ...(holidaysChanged ? { holidays } : {}),
      };
    },
    [isEditing],
  );

  const getUpdatedFormValues = useCallback(
    (values: ClassEditSchemaOutput): ClassFormValues => {
      const { schedules, levelRange, locationType, location, ...rest } = values;

      const originalSchedules = initial?.schedules ?? [];
      const { added, edited, deletedIds } = diffEntityArray(
        originalSchedules,
        schedules,
        "id" as const,
      );

      const updatedValues: ClassFormValues = {
        ...getFormValues(rest, dirtyFields, isEditing),
        addedSchedules: added.map(({ volunteers, instructors, ...s }) => ({
          volunteerUserIds: volunteers.map((v) => v.id),
          instructorUserIds: instructors.map((i) => i.id),
          ...s,
        })),
        updatedSchedules: edited.map((schedule) => {
          const original = originalSchedules.find((s) => s.id === schedule.id)!;
          const valueIdx = schedules.findIndex((s) => s.id === schedule.id);
          return getUpdatedScheduleValues(
            schedule,
            dirtyFields.schedules?.[valueIdx],
            original,
          );
        }) as any,
        deletedSchedules: deletedIds,
      };

      const isExercise = values.category.includes("Exercise");
      const effectiveLevelRange = isExercise ? levelRange : null;
      if (
        !isEditing ||
        initial.levelRange?.[0] !== effectiveLevelRange?.[0] ||
        initial.levelRange?.[1] !== effectiveLevelRange?.[1]
      ) {
        updatedValues.lowerLevel = effectiveLevelRange?.[0] ?? null;
        updatedValues.upperLevel = effectiveLevelRange?.[1] ?? null;
      }

      if (!!location?.trim()) {
        updatedValues.location = location;
        updatedValues.locationType = locationType;
      } else if (dirtyFields.location) {
        updatedValues.location = null;
        updatedValues.locationType = null;
      }

      return updatedValues;
    },
    [initial, isEditing, dirtyFields, getUpdatedScheduleValues],
  );

  const handleFormSubmit = useCallback(
    (values: ClassEditSchemaOutput, event?: React.BaseSyntheticEvent) => {
      // Read intent from this submission only. A failed validation must never
      // turn a later Save draft or Enter press into a publish.
      const submitter = (event?.nativeEvent as SubmitEvent | undefined)
        ?.submitter;
      const publish =
        submitter instanceof HTMLButtonElement && submitter.value === "publish";
      return onSubmit(getUpdatedFormValues(values), publish, isDirty);
    },
    [onSubmit, getUpdatedFormValues, isDirty],
  );

  return {
    handleFormSubmit,
  };
}
