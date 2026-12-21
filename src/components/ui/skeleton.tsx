import {
  AsideBody,
  AsideContainer,
  AsideHeader,
  AsideSection,
} from "@/components/aside";
import { cn } from "@/lib/utils";
import React from "react";

function Skeleton({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("animate-pulse rounded-md bg-accent", className)}
      {...props}
    />
  );
}

const FORM_FIELD_LABEL_WIDTHS = {
  xs: "w-14",
  sm: "w-16",
  md: "w-20",
  lg: "w-24",
  xl: "w-28",
} as const;

function FormFieldSkeleton({
  labelWidth = "md",
}: {
  labelWidth?: keyof typeof FORM_FIELD_LABEL_WIDTHS;
}) {
  return (
    <div>
      <Skeleton
        className={cn(FORM_FIELD_LABEL_WIDTHS[labelWidth], "h-4 mb-2")}
      />
      <Skeleton className="w-full h-9" />
    </div>
  );
}

function SkeletonList({
  numItems,
  containerClassName = "space-y-2",
  itemClassName,
  itemRenderer,
}: {
  numItems: number;
  containerClassName?: string;
  itemClassName?: string;
  itemRenderer?: (index: number) => React.ReactNode;
}) {
  return (
    <div className={containerClassName}>
      {Array.from({ length: numItems }, (_, itemIndex) =>
        itemRenderer ? (
          <React.Fragment key={itemIndex}>
            {itemRenderer(itemIndex)}
          </React.Fragment>
        ) : (
          <Skeleton key={itemIndex} className={itemClassName} />
        ),
      )}
    </div>
  );
}

function SkeletonListGroup({
  numGroups = 3,
  containerClassName = "space-y-3",
  titleContainerClassName = "pt-3 pb-2",
  titleClassName = "h-6 w-31",
  itemContainerClassName = "flex flex-col gap-3 px-5",
  itemClassName,
  itemRenderer,
}: {
  numGroups?: number;
  containerClassName?: string;
  titleContainerClassName?: string;
  titleClassName?: string;
  itemContainerClassName?: string;
  itemClassName?: string;
  itemRenderer?: (index: number) => React.ReactNode;
}) {
  return (
    <>
      {Array.from({ length: numGroups }, (_, groupIndex) => {
        const numItems = groupIndex + 1;

        return (
          <section key={groupIndex} className={containerClassName}>
            <div className={titleContainerClassName}>
              <Skeleton className={titleClassName} />
            </div>
            <SkeletonList
              numItems={numItems}
              containerClassName={itemContainerClassName}
              itemClassName={itemClassName}
              itemRenderer={itemRenderer}
            />
          </section>
        );
      })}
    </>
  );
}

function UserListSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div className="flex flex-col gap-3">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="inline-flex items-start gap-2">
          <Skeleton className="rounded-lg size-10 flex-shrink-0" />
          <div className="min-w-0 flex-1">
            <Skeleton className="h-4 w-2/3 mb-1" />
            <Skeleton className="h-3 w-1/2 mb-1" />
            <Skeleton className="h-3 w-40" />
          </div>
        </div>
      ))}
    </div>
  );
}

function SkeletonAside() {
  return (
    <AsideContainer aria-busy>
      <AsideHeader status={<Skeleton className="h-5 w-20" />}>
        <Skeleton className="h-7 w-3/5" />
        <Skeleton className="h-5 w-1/3" />
      </AsideHeader>

      <AsideBody>
        {[3, 2].map((rows, section) => (
          <AsideSection
            key={section}
            title={
              <span className="block h-4 w-16 animate-pulse rounded-md bg-accent" />
            }
          >
            {Array.from({ length: rows }, (_, i) => (
              <div key={i} className="flex items-center gap-4">
                <Skeleton className="h-4 w-30 shrink-0" />
                <Skeleton className="h-4 w-1/2" />
              </div>
            ))}
          </AsideSection>
        ))}
      </AsideBody>
    </AsideContainer>
  );
}

export {
  FormFieldSkeleton,
  Skeleton,
  SkeletonList,
  SkeletonListGroup,
  SkeletonAside,
  UserListSkeleton,
};
