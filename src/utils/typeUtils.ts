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

type IsPlainObject<T> = T extends object
  ? T extends ((...args: any[]) => any) | any[]
    ? false
    : true
  : false;

// Make missing keys appear as optional `never` so they union away
type _AllUnionFields<
  T,
  K extends PropertyKey = T extends unknown ? keyof T : never,
> = T extends unknown ? T & Partial<Record<Exclude<K, keyof T>, never>> : never;

// Deep: recursively apply the trick to nested object unions
export type DeepAllUnionFields<T> =
  IsPlainObject<T> extends true
    ? {
        [K in keyof _AllUnionFields<T>]: DeepAllUnionFields<
          _AllUnionFields<T>[K]
        >;
      }
    : T;
