import {
  useFormState,
  type Control,
  type FieldPath,
  type FieldValues,
} from "react-hook-form";

/**
 * Looks up the current errors of `name` and the fields under it, for showing an
 * error away from its own form adapter.
 *
 * React Hook Form changes its `errors` object in place, so React Compiler sees
 * the same object and skips the update. `formState` is new on every change.
 * Reading an error is what subscribes to it, so look up at least one on every
 * render.
 */
export function useFieldErrors<
  TFieldValues extends FieldValues,
  TName extends FieldPath<TFieldValues>,
  TTransformedValues = TFieldValues,
>(
  control: Control<TFieldValues, any, TTransformedValues>,
  name: TName | readonly TName[],
) {
  const formState = useFormState({ control, name });
  return (
    field: Extract<FieldPath<TFieldValues>, TName | `${TName}.${string}`>,
  ) => control.getFieldState(field, formState).error;
}
