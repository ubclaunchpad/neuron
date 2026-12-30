"use client";

import { useClassesPage } from "@/components/classes/list/classes-page-context";
import { ClassCard } from "@/components/classes/list/components/class-card";
import type { ListClass } from "@/models/class";

import { TypographyTitle } from "@/components/ui/typography";
import { getCategorySectionId } from "./class-categories-nav";
import { ClassCategorySection } from "../components/class-category-section";
import { ClassCardGrid } from "../components/class-card-grid";

export function ClassList() {
  const { groups } = useClassesPage();
  return (
    <div className="flex flex-col gap-6">
      {groups.map(({ category, classesWithoutSubCategory, subcategories }) => (
        <ClassCategorySection
          key={category}
          id={getCategorySectionId(category)}
          title={category}
        >
          {classesWithoutSubCategory.length > 0 && (
            <ClassCards classes={classesWithoutSubCategory} />
          )}
          {subcategories.map(({ name, items }) => (
            <div
              key={name}
              className="flex flex-col gap-3 scroll-mt-9 items-stretch px-5"
            >
              <TypographyTitle>{name}</TypographyTitle>
              <ClassCards classes={items} />
            </div>
          ))}
        </ClassCategorySection>
      ))}
    </div>
  );
}

function ClassCards({ classes }: { classes: ListClass[] }) {
  const { openAsideFor } = useClassesPage();
  return (
    <ClassCardGrid>
      {classes.map((c) => (
        <ClassCard
          key={c.id}
          classData={c}
          onClickAction={() => openAsideFor(c.id)}
        />
      ))}
    </ClassCardGrid>
  );
}
