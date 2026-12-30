import {
  get,
  useFormState,
  type Control,
  type FieldError,
  type FieldPath,
  type FieldValues,
  type UseFormStateReturn,
} from "react-hook-form";

function getFieldError<TFieldValues extends FieldValues>(
  formState: UseFormStateReturn<TFieldValues>,
  field: FieldPath<TFieldValues> | "root",
) {
  return get(formState.errors, field) as FieldError | undefined;
}

/**
 * Looks up the current errors of `name` and the fields under it, for showing an
 * error away from its own form adapter.
 *
 * React Hook Form changes its `errors` object in place, so React Compiler sees
 * the same object and skips the update. `formState` is new on every change, so
 * keep `formState.errors` inside `getFieldError` for the lookup to depend on it.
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
  // Reading `errors` is what subscribes to it. Do it here so a caller can look
  // an error up conditionally.
  getFieldError(formState, "root");

  return (
    field: Extract<FieldPath<TFieldValues>, TName | `${TName}.${string}`>,
  ) => getFieldError(formState, field);
}
