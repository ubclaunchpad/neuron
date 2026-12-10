import { nullthy } from "@/lib/nullthy";
import diff from "microdiff";
import type { FieldNamesMarkedBoolean, FieldValues } from "react-hook-form";
import type { Primitive } from "zod/v3";

export const filterFormFields = <T extends FieldValues>(
  allFields: T,
  dirtyFields: Partial<Readonly<FieldNamesMarkedBoolean<T>>>,
): Partial<T> => {
  const changedFieldValues = Object.keys(dirtyFields).reduce(
    (acc, currentField) => {
      return {
        ...acc,
        [currentField]: allFields[currentField],
      };
    },
    {} as Partial<T>,
  );

  return changedFieldValues;
};

export const diffArray = <T extends Primitive>(
  beforeArray: T[],
  afterArray: T[],
): {
  added: Array<T>;
  deleted: Array<T>;
} => {
  const beforeSet = new Set(beforeArray);
  const afterSet = new Set(afterArray);
  const added = afterArray.filter((item) => !beforeSet.has(item));
  const deleted = beforeArray.filter((item) => !afterSet.has(item));
  return { added, deleted };
};

/**
 * Diffs two entity lists by id. `TBefore` and `TAfter` may differ, e.g. form
 * input values compared against the parsed (output) values.
 */
export const diffEntityArray = <
  TBefore extends Record<string, any>,
  TAfter extends Record<string, any>,
  TId extends keyof TBefore & keyof TAfter,
>(
  beforeArray: TBefore[],
  afterArray: TAfter[],
  idKey: TId,
): {
  added: Array<Omit<TAfter, TId>>;
  edited: Array<TAfter & Record<TId, NonNullable<TAfter[TId]>>>;
  deletedIds: Array<NonNullable<TBefore[TId]>>;
} => {
  const added: Array<Omit<TAfter, TId>> = [];
  const edited: Array<TAfter & Record<TId, NonNullable<TAfter[TId]>>> = [];
  const deletedIds: Array<NonNullable<TBefore[TId]>> = [];

  // Added
  added.push(...afterArray.filter((a) => !a[idKey]));

  // Edited
  const beforeById = new Map<unknown, TBefore>(
    beforeArray.map((b) => [b[idKey], b]),
  );
  const afterById = new Map<unknown, TAfter>(
    afterArray.filter((a) => !!a[idKey]).map((a) => [a[idKey], a]),
  );
  for (const [id, after] of afterById) {
    const before = beforeById.get(id);

    if (!before) continue;

    const changes = diff(before, after);
    if (changes.length > 0) {
      edited.push(after);
    }
  }

  // Deleted
  for (const [id] of beforeById) {
    if (!afterById.has(id)) {
      deletedIds.push(id as NonNullable<TBefore[TId]>);
    }
  }

  return { added, edited, deletedIds };
};

export type DirtyFields<TFieldValues extends FieldValues> = Partial<
  Readonly<FieldNamesMarkedBoolean<TFieldValues>>
>;

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export function getFormValues<TFieldValues extends FieldValues>(
  allValues: TFieldValues,
  dirtyFields: DirtyFields<TFieldValues> | undefined,
  editMode: boolean,
): Partial<TFieldValues> {
  return getFormValuesRecursive(
    allValues,
    dirtyFields,
    editMode,
  ) as Partial<TFieldValues>;
}

function getFormValuesRecursive(
  values: Record<string, unknown>,
  dirty: unknown,
  editMode: boolean,
): Record<string, unknown> {
  const dirtyValues: Record<string, unknown> = {};

  Object.keys(values).forEach((key) => {
    const currentValue = values[key];
    const isDirty = (dirty as Record<string, unknown> | null | undefined)?.[
      key
    ];

    // grab the field if it's dirty, or if we're creating and it has some value
    // (default values usually won't be dirty)
    const hasEmptyValue =
      isPlainObject(currentValue) && currentValue.value === "";
    if (isDirty || (!editMode && !nullthy(currentValue) && !hasEmptyValue)) {
      if (isPlainObject(currentValue)) {
        dirtyValues[key] = getFormValuesRecursive(
          currentValue,
          isDirty,
          editMode,
        );
      } else {
        dirtyValues[key] = currentValue ?? null;
      }
    }
  });

  return dirtyValues;
}
