import { CLASS_CATEGORIES } from "@/components/classes/constants";
import type { ListClass } from "@/models/class";
import { groupBy } from "@/utils/arrayUtils";

/** Categories the program doesn't list go last. */
function categoryOrder(category: string) {
  const index = (CLASS_CATEGORIES as readonly string[]).indexOf(category);
  return index < 0 ? CLASS_CATEGORIES.length : index;
}

// The list and the aside arrows must traverse the same groups.
export function groupClasses(classes: ListClass[]) {
  return [...groupBy(classes, (c) => c.category)]
    .sort(
      ([a], [b]) => categoryOrder(a) - categoryOrder(b) || a.localeCompare(b),
    )
    .map(([category, items]) => ({
      category,
      classesWithoutSubCategory: items.filter((c) => !c.subcategory),
      subcategories: [...groupBy(items, (c) => c.subcategory ?? "")].flatMap(
        ([name, items]) => (name ? [{ name, items }] : []),
      ),
    }));
}
