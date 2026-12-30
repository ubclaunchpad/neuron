"use client";

import { PreviewCard as PreviewCardPrimitive } from "@base-ui/react/preview-card";
import { cn } from "@/lib/utils";

/** A small read-only card that previews what a click opens. */
function PreviewCard(props: PreviewCardPrimitive.Root.Props) {
  return <PreviewCardPrimitive.Root data-slot="preview-card" {...props} />;
}

/**
 * The card is click-through, so the mouse can reach the items it covers in a
 * dense grid. The mouse then cannot rest on the card, which WCAG 1.4.13 asks
 * for, so clicking the item must show the same content.
 */
function PreviewCardContent({
  className,
  anchor,
  side = "bottom",
  align = "center",
  collisionBoundary,
  ...props
}: PreviewCardPrimitive.Popup.Props &
  Pick<
    PreviewCardPrimitive.Positioner.Props,
    "align" | "anchor" | "collisionBoundary" | "side"
  >) {
  return (
    <PreviewCardPrimitive.Portal>
      <PreviewCardPrimitive.Positioner
        anchor={anchor}
        align={align}
        side={side}
        sideOffset={6}
        collisionBoundary={collisionBoundary}
        collisionPadding={8}
        // Below side panels, which can overlap the page being previewed.
        className="pointer-events-none isolate z-30 data-[anchor-hidden]:invisible"
      >
        <PreviewCardPrimitive.Popup
          data-slot="preview-card-content"
          className={cn(
            "w-64 max-w-(--available-width) origin-(--transform-origin) rounded-md border bg-popover p-2 text-xs text-popover-foreground shadow-md outline-none data-open:duration-100 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95",
            className,
          )}
          {...props}
        />
      </PreviewCardPrimitive.Positioner>
    </PreviewCardPrimitive.Portal>
  );
}

export { PreviewCard, PreviewCardContent };
