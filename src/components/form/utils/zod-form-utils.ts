import z from "zod";

/** A cleared text field submits "" for a column that stores null. */
export function asNullishField<T extends z.ZodTypeAny>(schema: T) {
  return z.union([z.literal("").transform(() => null), schema.nullable()]);
}
