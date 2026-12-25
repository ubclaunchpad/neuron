import { getFormValues } from "@/utils/formUtils";
import { scheduleChanges, needsEffectiveDate } from "../schedule-changes";
import { useFormState } from "react-hook-form";
import { useClassForm } from "../class-form-provider";
import type { ClassEditSchemaOutput, ClassFormValues } from "../schema";

export type ClassSubmit = (
  data: ClassFormValues,
  publish: boolean,
  dirty: boolean,
) => Promise<void>;

export function useClassFormSubmit(onSubmit: ClassSubmit) {
  const { form, initial, editingClass } = useClassForm();
  const isEditing = !!editingClass;
  const { dirtyFields, isDirty } = useFormState({ control: form.control });

  return (values: ClassEditSchemaOutput, event?: React.BaseSyntheticEvent) => {
    const {
      schedules: _schedules,
      changeFrom: _from,
      endedSchedules: _ends,
      levelRange,
      locationType,
      location,
      ...rest
    } = values;

    const changes = scheduleChanges(initial, values);
    if (
      editingClass?.published &&
      !changes.changeFrom &&
      needsEffectiveDate(changes)
    ) {
      form.setError(
        "changeFrom",
        { message: "Choose an effective date for these schedule changes." },
        { shouldFocus: true },
      );
      return;
    }

    const updatedValues: ClassFormValues = {
      ...getFormValues(rest, dirtyFields, isEditing),
      ...changes,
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

    // Read intent from this submission only. A failed validation must never
    // turn a later Save draft or Enter press into a publish.
    const submitter = (event?.nativeEvent as SubmitEvent | undefined)
      ?.submitter;
    const publish =
      submitter instanceof HTMLButtonElement && submitter.value === "publish";
    return onSubmit(updatedValues, publish, isDirty);
  };
}
