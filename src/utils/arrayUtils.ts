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

/** Groups `value(item)` by `key(item)`, keeping the order of `items`. */
export function groupValues<TItem, TKey, TValue>(
  items: readonly TItem[],
  key: (item: TItem) => TKey,
  value: (item: TItem) => TValue,
): Map<TKey, TValue[]> {
  const groups = new Map<TKey, TValue[]>();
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
