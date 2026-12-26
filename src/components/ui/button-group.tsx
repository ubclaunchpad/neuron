import type * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

// Base UI inserts focus guards around open pickers. Count only slotted controls
// when joining borders so those hidden siblings cannot change the group edges.
const buttonGroupVariants = cva(
  "flex w-fit items-stretch has-[>[data-slot=button-group]]:gap-2 [&>[data-slot]]:focus-visible:relative [&>[data-slot]]:focus-visible:z-10 [&>[data-slot=select-trigger]:not([class*='w-'])]:w-fit [&>input]:flex-1",
  {
    variants: {
      orientation: {
        horizontal:
          "[&>:nth-child(n+2_of_[data-slot])]:rounded-l-none [&>:nth-child(n+2_of_[data-slot])]:border-l-0 [&>[data-slot]:not(:nth-last-child(1_of_[data-slot]))]:rounded-r-none",
        vertical:
          "flex-col [&>:nth-child(n+2_of_[data-slot])]:rounded-t-none [&>:nth-child(n+2_of_[data-slot])]:border-t-0 [&>[data-slot]:not(:nth-last-child(1_of_[data-slot]))]:rounded-b-none",
      },
    },
    defaultVariants: {
      orientation: "horizontal",
    },
  },
);

function ButtonGroup({
  className,
  orientation,
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof buttonGroupVariants>) {
  return (
    <div
      role="group"
      data-slot="button-group"
      data-orientation={orientation}
      className={cn(buttonGroupVariants({ orientation }), className)}
      {...props}
    />
  );
}

export { ButtonGroup, buttonGroupVariants };
