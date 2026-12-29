"use client";

import { useClassesPage } from "@/components/classes/list/classes-page-context";
import { ClassCard } from "@/components/classes/list/components/class-card";

import { TypographyTitle } from "@/components/ui/typography";
import { getCategorySectionId } from "./class-categories-nav";
import { ClassCategorySection } from "../components/class-category-section";
import { ClassCardGrid } from "../components/class-card-grid";

export function ClassList() {
  const { groups, openAsideFor } = useClassesPage();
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
