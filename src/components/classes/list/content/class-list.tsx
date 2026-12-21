"use client";

import { useClassesPage } from "@/components/classes/list/class-list-view";
import { ClassCard } from "@/components/classes/list/components/class-card";
import type { ListClass } from "@/models/class";

import { TypographyTitle } from "@/components/ui/typography";
import { CLASS_CATEGORIES, DEFAULT_CLASS_CATEGORY } from "../../constants";
import { getCategorySectionId } from "./class-categories-nav";
import { ClassCategorySection } from "../components/class-category-section";
import { ClassCardGrid } from "../components/class-card-grid";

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
export function ClassList({
  groups,
}: {
  groups: ReturnType<typeof groupClasses>;
}) {
  const { openAsideFor } = useClassesPage();
  return (
    <div className="flex flex-col gap-6">
      {groups.map(({ category, classesWithoutSubCategory, subcategories }) => {
        const sectionId = getCategorySectionId(category);
        return (
          <ClassCategorySection key={category} id={sectionId} title={category}>
            {classesWithoutSubCategory.length > 0 && (
              <ClassCardGrid>
                {classesWithoutSubCategory.map((c) => (
                  <ClassCard
                    key={c.id}
                    classData={c}
                    onClickAction={() => openAsideFor(c.id)}
                  />
                ))}
              </ClassCardGrid>
            )}
            {subcategories.map(
              ({ name: subcategory, items: classesForSubcategory }) => (
                <div
                  key={subcategory}
                  className="flex flex-col gap-3 scroll-mt-9 items-stretch px-5"
                >
                  <TypographyTitle>{subcategory}</TypographyTitle>
                  <ClassCardGrid>
                    {classesForSubcategory.map((c) => (
                      <ClassCard
                        key={c.id}
                        classData={c}
                        onClickAction={() => openAsideFor(c.id)}
                      />
                    ))}
                  </ClassCardGrid>
                </div>
              ),
            )}
          </ClassCategorySection>
        );
      })}
    </div>
  );
}
