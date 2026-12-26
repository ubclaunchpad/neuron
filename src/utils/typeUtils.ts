import type { z } from "zod";

type EnumRecordFromUnion<
  TEnum extends z.ZodEnum<any>,
  TValue = TEnum["options"][number],
> = {
  [K in TValue extends string ? TValue : never]: K;
} & {
  readonly values: [TValue, ...TValue[]];
  getName: (value: TValue) => string;
};

export function createStringEnum<E extends z.ZodEnum<any>>(
  e: E,
): EnumRecordFromUnion<E> {
  const record = Object.fromEntries(e.options.map((v) => [v, v]));
  // zod types `def.entries` as `any` for `ZodEnum<any>`.
  const entries: Record<string, string> = e.def.entries;

  return Object.assign(record, {
    values: e.options,
    getName: (value: string) => entries[value],
  }) as EnumRecordFromUnion<E>;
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
