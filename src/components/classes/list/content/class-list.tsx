"use client";

import { useClassesPage } from "@/components/classes/list/class-list-view";
import {
  ClassCard,
  type ClassCardStaffing,
} from "@/components/classes/list/components/class-card";
import type { ListClass } from "@/models/class";
import { useLayoutEffect, useMemo } from "react";
import { scrollToElement } from "@/lib/dom";
import { TypographyTitle } from "@/components/ui/typography";
import { CLASS_CATEGORIES, DEFAULT_CLASS_CATEGORY } from "../../constants";
import { getCategorySectionId } from "./class-categories-nav";
import { ClassCategorySection } from "../components/class-category-section";
import { ClassCardGrid } from "../components/class-card-grid";

type ClassCategory = (typeof CLASS_CATEGORIES)[number];
const CATEGORY_ORDER = new Map<ClassCategory, number>(
  CLASS_CATEGORIES.map((category, index) => [category, index]),
);

export function ClassList({
  classes,
  staffingFor,
}: {
  classes: ListClass[];
  /** Staffing chip config per class; omitted when staffing is unavailable. */
  staffingFor?: (classId: string) => ClassCardStaffing | undefined;
}) {
  const { openAsideFor, contentScrollRef } = useClassesPage();

  useLayoutEffect(() => {
    const scroller = contentScrollRef.current;
    const category = window.location.hash.slice(1);
    if (!scroller || !category) return;
    const section = scroller.querySelector<HTMLElement>(
      `#${CSS.escape(category)}`,
    );
    if (section) scrollToElement(section, { scroller, behavior: "instant" });
  }, [contentScrollRef]);

  // Group classes by category and sort groups by the configured category order
  const classesByCategory = useMemo(() => {
    const grouped: Record<ClassCategory, ListClass[]> = classes.reduce(
      (rec, c) => {
        const category =
          (c.category as ClassCategory) ?? DEFAULT_CLASS_CATEGORY;
        rec[category] = [...(rec[category] ?? []), c];
        return rec;
      },
      {} as Record<ClassCategory, ListClass[]>,
    );

    return Object.entries(grouped).sort(([a], [b]) => {
      const aOrder = CATEGORY_ORDER.get(a as ClassCategory);
      const bOrder = CATEGORY_ORDER.get(b as ClassCategory);

      if (aOrder === undefined && bOrder === undefined) {
        return a.localeCompare(b);
      }
      if (aOrder === undefined) return 1;
      if (bOrder === undefined) return -1;
      return aOrder - bOrder;
    });
  }, [classes]);

  return (
    <div className="flex flex-col gap-6">
      {classesByCategory.map(([category, classesForCategory]) => {
        const sectionId = getCategorySectionId(category);

        const classesWithoutSubCategory = classesForCategory.filter(
          (c) => !c.subcategory,
        );

        // Group classes by subcategory
        const classesBySubcategory = classesForCategory.reduce(
          (rec, c) => {
            if (!c.subcategory) return rec; // Skip those without subcategory
            const subcategory = c.subcategory;
            rec[subcategory] = [...(rec[subcategory] ?? []), c];
            return rec;
          },
          {} as Record<string, ListClass[]>,
        );

        return (
          <ClassCategorySection key={category} id={sectionId} title={category}>
            {classesWithoutSubCategory.length > 0 && (
              <ClassCardGrid>
                {classesWithoutSubCategory.map((c) => (
                  <ClassCard
                    key={c.id}
                    classData={c}
                    onClickAction={() => openAsideFor(c.id)}
                    staffing={staffingFor?.(c.id)}
                  />
                ))}
              </ClassCardGrid>
            )}
            {Object.entries(classesBySubcategory ?? {}).map(
              ([subcategory, classesForSubcategory]) => (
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
                        staffing={staffingFor?.(c.id)}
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
