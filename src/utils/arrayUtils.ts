export function uniqueDefined<T>(arr: Array<T | null | undefined>): T[] {
  return Array.from(new Set(arr.filter((x): x is T => x != null)));
}

export function wrapIfNotArray<T>(value: T | T[]): T[] {
  return Array.isArray(value) ? value : [value];
}

export function toMap<T>(
  this: void,
  array: T[],
  key: keyof T = "id" as keyof T,
): Map<T[keyof T], T> {
  return new Map(array.map((item) => [item[key], item]));
}

/** Groups items, or a value from each, in the order each key first appears. */
export function groupBy<T, K>(
  items: readonly T[],
  key: (item: T) => K,
): Map<K, T[]>;
export function groupBy<T, K, V>(
  items: readonly T[],
  key: (item: T) => K,
  value: (item: T) => V,
): Map<K, V[]>;
export function groupBy<T, K>(
  items: readonly T[],
  key: (item: T) => K,
  value: (item: T) => unknown = (item) => item,
): Map<K, unknown[]> {
  const groups = new Map<K, unknown[]>();
  for (const item of items) {
    const group = groups.get(key(item));
    if (group) group.push(value(item));
    else groups.set(key(item), [value(item)]);
  }
  return groups;
}

/**
 * Collects the rejection reasons from `Promise.allSettled` results.
 * `PromiseRejectedResult.reason` is typed `any`; this narrows it to `unknown`.
 */
export function rejectionReasons(
  results: readonly PromiseSettledResult<unknown>[],
): unknown[] {
  return results.flatMap((result) =>
    result.status === "rejected" ? [result.reason as unknown] : [],
  );
}
