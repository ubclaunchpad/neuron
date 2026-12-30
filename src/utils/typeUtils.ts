type StringEnum<T extends string> = { readonly [K in T]: K } & {
  readonly values: [T, ...T[]];
};

/**
 * Turns a zod string enum into a runtime record: `Role.admin`, `Role.values`
 * and, when display labels are given, `Role.getName(value)`.
 */
export function createStringEnum<T extends string>(schema: {
  options: T[];
}): StringEnum<T>;
export function createStringEnum<T extends string>(
  schema: { options: T[] },
  labels: Record<T, string>,
): StringEnum<T> & { getName: (value: T) => string };
export function createStringEnum<T extends string>(
  schema: { options: T[] },
  labels?: Record<T, string>,
) {
  return {
    ...Object.fromEntries(schema.options.map((value) => [value, value])),
    values: schema.options,
    ...(labels && { getName: (value: T) => labels[value] }),
  };
}
