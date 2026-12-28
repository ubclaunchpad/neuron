"use client";

import { PreviewCard as PreviewCardPrimitive } from "@base-ui/react/preview-card";
import { cn } from "@/lib/utils";

/**
 * A small card that previews a trigger's target while the mouse rests on it.
 * It opens on mouse hover and keyboard focus only, never on touch, and the
 * mouse passes through it, so what it covers can still be hovered, clicked
 * and scrolled. Keep it to read-only summaries of what the click opens.
 */
function PreviewCard<Payload>(props: PreviewCardPrimitive.Root.Props<Payload>) {
  return <PreviewCardPrimitive.Root data-slot="preview-card" {...props} />;
}

/** Renders an `<a>` unless `render` swaps the element. */
function PreviewCardTrigger<Payload>(
  props: PreviewCardPrimitive.Trigger.Props<Payload>,
) {
  return (
    <PreviewCardPrimitive.Trigger data-slot="preview-card-trigger" {...props} />
  );
}

function PreviewCardContent({
  className,
  side = "bottom",
  align = "center",
  alignOffset = 0,
  ...props
}: PreviewCardPrimitive.Popup.Props &
  Pick<
    PreviewCardPrimitive.Positioner.Props,
    "align" | "alignOffset" | "side"
  >) {
  return (
    <PreviewCardPrimitive.Portal>
      <PreviewCardPrimitive.Positioner
        align={align}
        alignOffset={alignOffset}
        side={side}
        collisionPadding={8}
        // Padding rather than an offset sets the card apart: Base UI holds a
        // card open while the mouse rests in the gap between the two. They
        // overlap by a pixel because it counts one on either side.
        sideOffset={-1}
        className="pointer-events-none isolate z-50 data-[anchor-hidden]:invisible data-[side=bottom]:pt-1.5 data-[side=left]:pr-1.5 data-[side=right]:pl-1.5 data-[side=top]:pb-1.5"
      >
        <PreviewCardPrimitive.Popup
          data-slot="preview-card-content"
          // Exit immediately. An event can unmount before a fade-out finishes,
          // leaving the positioner without an anchor.
          className={cn(
            "w-72 max-w-(--available-width) origin-(--transform-origin) rounded-lg border bg-popover p-3 text-sm text-popover-foreground shadow-md outline-none data-open:duration-100 data-[side=bottom]:slide-in-from-top-2 data-[side=inline-end]:slide-in-from-left-2 data-[side=inline-start]:slide-in-from-right-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:invisible",
            className,
          )}
          {...props}
        />
      </PreviewCardPrimitive.Positioner>
    </PreviewCardPrimitive.Portal>
  );
}

const createPreviewCardHandle = PreviewCardPrimitive.createHandle;
type PreviewCardHandle<Payload> = PreviewCardPrimitive.Handle<Payload>;

export {
  PreviewCard,
  PreviewCardContent,
  PreviewCardTrigger,
  createPreviewCardHandle,
  type PreviewCardHandle,
};
