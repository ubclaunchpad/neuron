"use client";

import type * as React from "react";
import { ScrollArea as ScrollAreaPrimitive } from "@base-ui/react/scroll-area";
import { cn } from "@/lib/utils";

type ScrollAreaProps = ScrollAreaPrimitive.Root.Props & {
  viewPortClassName?: string;
  orientation?: "vertical" | "horizontal";
  viewPortRef?: React.Ref<HTMLDivElement>;
  scrollShadow?: boolean;
};

function ScrollArea({
  className,
  children,
  viewPortClassName,
  viewPortRef,
  orientation = "vertical",
  scrollShadow = false,
  onScroll,
  ...props
}: ScrollAreaProps) {
  return (
    <ScrollAreaPrimitive.Root
      data-slot="scroll-area"
      className={cn(
        "relative flex flex-col overflow-hidden",
        scrollShadow &&
          "-my-1 -mr-4 -ml-1 pr-3 before:pointer-events-none before:absolute before:-top-2.5 before:right-3 before:left-0 before:z-10 before:h-2.5 before:opacity-0 before:shadow-scroll-top before:transition-opacity before:duration-150 before:content-[''] data-[overflow-y-start]:before:opacity-100 after:pointer-events-none after:absolute after:right-3 after:-bottom-2.5 after:left-0 after:z-10 after:h-2.5 after:opacity-0 after:shadow-scroll-bottom after:transition-opacity after:duration-150 after:content-[''] data-[overflow-y-end]:after:opacity-100",
        className,
      )}
      {...props}
    >
      <ScrollAreaPrimitive.Viewport
        data-slot="scroll-area-viewport"
        ref={viewPortRef}
        onScroll={onScroll}
        className={cn(
          "min-h-0 w-full flex-1 rounded-[inherit] transition-[color,box-shadow] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-1 [&>div]:block!",
          viewPortClassName,
        )}
      >
        {scrollShadow ? (
          // Base UI sets inline `minWidth: "fit-content"` on Content; `!` overrides
          // it so truncated/nowrap children shrink within the viewport instead of
          // overflowing horizontally. `p-1` reserves room inside the clipping
          // viewport for outward selection and focus rings, offset by `-my-1 -ml-1 -mr-4` on Root.
          <ScrollAreaPrimitive.Content className="min-w-0! p-1">
            {children}
          </ScrollAreaPrimitive.Content>
        ) : (
          children
        )}
      </ScrollAreaPrimitive.Viewport>
      <ScrollBar orientation={orientation} />
      <ScrollAreaPrimitive.Corner />
    </ScrollAreaPrimitive.Root>
  );
}

function ScrollBar({
  className,
  orientation = "vertical",
  ...props
}: ScrollAreaPrimitive.Scrollbar.Props) {
  return (
    <ScrollAreaPrimitive.Scrollbar
      data-slot="scroll-area-scrollbar"
      data-orientation={orientation}
      orientation={orientation}
      className={cn(
        "z-30 flex touch-none p-px transition-colors select-none data-[orientation=horizontal]:h-2.5 data-[orientation=horizontal]:flex-col data-[orientation=horizontal]:border-t data-[orientation=horizontal]:border-t-transparent data-[orientation=vertical]:h-full data-[orientation=vertical]:w-2.5 data-[orientation=vertical]:border-l data-[orientation=vertical]:border-l-transparent",
        className,
      )}
      {...props}
    >
      <ScrollAreaPrimitive.Thumb
        data-slot="scroll-area-thumb"
        className="relative flex-1 rounded-full bg-border"
      />
    </ScrollAreaPrimitive.Scrollbar>
  );
}

export { ScrollArea };
