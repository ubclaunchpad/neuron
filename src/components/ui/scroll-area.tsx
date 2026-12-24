"use client";

import * as React from "react";
import { ScrollArea as ScrollAreaPrimitive } from "@base-ui/react/scroll-area";
import { useVirtualizer } from "@tanstack/react-virtual";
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

interface VirtualizedScrollAreaProps<T> {
  items: T[];
  renderItem: (item: T, index: number) => React.ReactNode;
  overscan?: number;
  estimateSize: (index: number) => number;
  getItemKey?: (index: number) => string | number;
  listHeight: number;
  className?: string;
  initialScroll?: { index: number; clickAfterScroll: boolean };
}

export interface VirtualizedScrollAreaRef {
  scrollToIndex: (
    index: number,
    options?: {
      align?: "start" | "center" | "end";
      behavior?: "auto" | "smooth";
    },
  ) => void;
}

function VirtualizedScrollArea<T>({
  items,
  renderItem,
  overscan = 5,
  estimateSize,
  getItemKey,
  listHeight,
  initialScroll,
  ...props
}: VirtualizedScrollAreaProps<T>) {
  "use no memo"; // TanStack Virtual exposes mutable methods that must be read on every render.
  const parentRef = React.useRef<HTMLDivElement>(null);
  // eslint-disable-next-line react-hooks/incompatible-library -- This component opts out of compilation so mutable virtualizer reads stay live.
  const rowVirtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => parentRef.current,
    estimateSize,
    overscan,
    getItemKey: getItemKey ?? ((index) => index),
  });

  const virtualItems = rowVirtualizer.getVirtualItems();

  React.useEffect(() => {
    if (!initialScroll || initialScroll.index < 0) return;

    rowVirtualizer.scrollToIndex(initialScroll.index, {
      align: "start",
      behavior: "auto",
    });

    if (initialScroll.clickAfterScroll) {
      const timeout = window.setTimeout(() => {
        const targetElement = parentRef.current?.querySelector(
          `[data-virtual-index="${initialScroll.index}"]`,
        );
        const renderedElement = targetElement?.children[0];
        if (renderedElement instanceof HTMLElement) renderedElement.click();
      }, 100);
      return () => window.clearTimeout(timeout);
    }
  }, [initialScroll, rowVirtualizer]);

  return (
    <ScrollArea
      style={{ height: `${listHeight}px` }}
      viewPortRef={parentRef}
      {...props}
    >
      <div
        style={{
          height: `${rowVirtualizer.getTotalSize()}px`,
          width: "100%",
          position: "relative",
        }}
      >
        {virtualItems.map((virtualItem) => (
          <div
            key={virtualItem.key}
            data-virtual-index={virtualItem.index}
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              width: "100%",
              height: `${virtualItem.size}px`,
              transform: `translateY(${virtualItem.start}px)`,
            }}
          >
            {renderItem(items[virtualItem.index]!, virtualItem.index)}
          </div>
        ))}
      </div>
    </ScrollArea>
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

export { ScrollArea, ScrollBar, VirtualizedScrollArea };
