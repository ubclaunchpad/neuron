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

/** Repeats one placeholder item. */
function SkeletonList({
  numItems,
  item,
  className = "space-y-2",
}: {
  numItems: number;
  item: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={className}>
      {Array.from({ length: numItems }, (_, index) => (
        <React.Fragment key={index}>{item}</React.Fragment>
      ))}
    </div>
  );
}

/** Stands in for a list grouped by day, with a longer group each time. */
function SkeletonListGroup({ item }: { item: React.ReactNode }) {
  return [1, 2, 3].map((numItems) => (
    <section key={numItems} className="space-y-3">
      <div className="pt-3 pb-2">
        <Skeleton className="h-6 w-31" />
      </div>
      <SkeletonList
        numItems={numItems}
        item={item}
        className="flex flex-col gap-3 px-5"
      />
    </section>
  ));
}

export { FormFieldSkeleton, Skeleton, SkeletonList, SkeletonListGroup };
