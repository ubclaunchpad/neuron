"use client";

import { PreviewCard as PreviewCardPrimitive } from "@base-ui/react/preview-card";
import { cn } from "@/lib/utils";

/**
 * A small card that previews what a click opens. It shows on mouse hover and
 * keyboard focus, never on touch, so keep it to read-only summaries.
 */
function PreviewCard(props: PreviewCardPrimitive.Root.Props) {
  return <PreviewCardPrimitive.Root data-slot="preview-card" {...props} />;
}

/** Renders an `<a>` unless `render` swaps the element. */
function PreviewCardTrigger(props: PreviewCardPrimitive.Trigger.Props) {
  return (
    <PreviewCardPrimitive.Trigger data-slot="preview-card-trigger" {...props} />
  );
}

/**
 * Pass `anchor` to place a controlled card without a trigger.
 *
 * `clickThrough` lets the mouse reach what the card covers, for dense grids
 * where it lands on neighbouring items. The mouse then cannot rest on the card,
 * which WCAG 1.4.13 asks for, so only use it when a click on the item shows the
 * same content.
 *
 * `layer="page"` keeps the card under side panels, which can overlap the page
 * it previews.
 */
function PreviewCardContent({
  className,
  clickThrough = false,
  layer = "overlay",
  anchor,
  side = "bottom",
  sideOffset = 6,
  align = "center",
  alignOffset = 0,
  collisionBoundary,
  ...props
}: PreviewCardPrimitive.Popup.Props &
  Pick<
    PreviewCardPrimitive.Positioner.Props,
    | "align"
    | "alignOffset"
    | "anchor"
    | "collisionBoundary"
    | "side"
    | "sideOffset"
  > & { clickThrough?: boolean; layer?: "overlay" | "page" }) {
  return (
    <PreviewCardPrimitive.Portal>
      <PreviewCardPrimitive.Positioner
        anchor={anchor}
        align={align}
        alignOffset={alignOffset}
        side={side}
        sideOffset={sideOffset}
        collisionBoundary={collisionBoundary}
        collisionPadding={8}
        className={cn(
          "isolate data-[anchor-hidden]:invisible",
          layer === "page" ? "z-30" : "z-50",
          clickThrough && "pointer-events-none",
        )}
      >
        <PreviewCardPrimitive.Popup
          data-slot="preview-card-content"
          className={cn(
            "w-64 max-w-(--available-width) origin-(--transform-origin) rounded-md border bg-popover p-2 text-xs text-popover-foreground shadow-md outline-none data-open:duration-100 data-[side=bottom]:slide-in-from-top-2 data-[side=inline-end]:slide-in-from-left-2 data-[side=inline-start]:slide-in-from-right-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:invisible",
            className,
          )}
          {...props}
        />
      </PreviewCardPrimitive.Positioner>
    </PreviewCardPrimitive.Portal>
  );
}

export { PreviewCard, PreviewCardContent, PreviewCardTrigger };
