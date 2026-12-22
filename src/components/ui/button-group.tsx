import * as React from "react";
import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

import { Separator } from "@/components/ui/separator";

// Base UI inserts focus guards around open pickers. Count only slotted controls
// when joining borders so those hidden siblings cannot change the group edges.
const buttonGroupVariants = cva(
  "flex w-fit items-stretch has-[>[data-slot=button-group]]:gap-2 [&>[data-slot]]:focus-visible:relative [&>[data-slot]]:focus-visible:z-10 [&>[data-slot=select-trigger]:not([class*='w-'])]:w-fit [&>input]:flex-1 has-[>[data-slot=button-group]]:has-[>[data-slot=button-group-separator]]:gap-3",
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

function ButtonGroupText({
  className,
  render,
  asChild = false,
  children,
  ...props
}: useRender.ComponentProps<"div"> & { asChild?: boolean }) {
  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(
      {
        className: cn(
          "flex items-center gap-2 rounded-md border bg-muted px-4 text-sm font-medium shadow-xs [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4",
          className,
        ),
        children: asChild ? undefined : children,
      },
      props,
    ),
    render: asChild && React.isValidElement(children) ? children : render,
    state: {
      slot: "button-group-text",
    },
  });
}

function ButtonGroupSeparator({
  className,
  orientation = "vertical",
  ...props
}: React.ComponentProps<typeof Separator>) {
  return (
    <Separator
      data-slot="button-group-separator"
      orientation={orientation}
      className={cn(
        "relative m-0! h-7! w-0.5! self-center rounded-full! bg-input data-[orientation=vertical]:h-auto",
        className,
      )}
      {...props}
    />
  );
}

export {
  ButtonGroup,
  ButtonGroupSeparator,
  ButtonGroupText,
  buttonGroupVariants,
};
