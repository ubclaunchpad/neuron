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

/** Groups items by key, in the order each key first appears. */
export function groupBy<T, K>(items: T[], key: (item: T) => K): Map<K, T[]> {
  const groups = new Map<K, T[]>();
  for (const item of items) {
    const group = groups.get(key(item));
    if (group) group.push(item);
    else groups.set(key(item), [item]);
  }
  return groups;
}

export function range(start: number, end: number, step = 1) {
  return Array.from(
    { length: Math.floor((end - start) / step) },
    (v, i) => start + i * step,
  );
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
