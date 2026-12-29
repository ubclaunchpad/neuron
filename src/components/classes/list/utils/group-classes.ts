import {
  CLASS_CATEGORIES,
  DEFAULT_CLASS_CATEGORY,
} from "@/components/classes/constants";
import type { ListClass } from "@/models/class";

type ClassCategory = (typeof CLASS_CATEGORIES)[number];
const CATEGORY_ORDER = new Map<ClassCategory, number>(
  CLASS_CATEGORIES.map((category, index) => [category, index]),
);

// The list and the aside arrows must traverse the same groups.
export function groupClasses(classes: ListClass[]) {
  const grouped: Record<ClassCategory, ListClass[]> = classes.reduce(
    (rec, c) => {
      const category = (c.category as ClassCategory) ?? DEFAULT_CLASS_CATEGORY;
      rec[category] = [...(rec[category] ?? []), c];
      return rec;
    },
    {} as Record<ClassCategory, ListClass[]>,
  );

  return Object.entries(grouped)
    .sort(([a], [b]) => {
      const aOrder = CATEGORY_ORDER.get(a as ClassCategory);
      const bOrder = CATEGORY_ORDER.get(b as ClassCategory);

      if (aOrder === undefined && bOrder === undefined) {
        return a.localeCompare(b);
      }
      if (aOrder === undefined) return 1;
      if (bOrder === undefined) return -1;
      return aOrder - bOrder;
    })
    .map(([category, items]) => {
      const groups = new Map<string, ListClass[]>();
      for (const item of items) {
        const key = item.subcategory ?? "";
        const group = groups.get(key);
        if (group) group.push(item);
        else groups.set(key, [item]);
      }
      const classesWithoutSubCategory = groups.get("") ?? [];
      groups.delete("");
      return {
        category,
        classesWithoutSubCategory,
        subcategories: Array.from(groups, ([name, items]) => ({ name, items })),
      };
    });
}
