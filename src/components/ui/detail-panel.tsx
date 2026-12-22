"use client";

import * as React from "react";
import { Dialog } from "@base-ui/react/dialog";
import { cn } from "@/lib/utils";

export function DetailPanel({
  open,
  onOpenChange,
  side = "right",
  className,
  children,
  ...props
}: Dialog.Popup.Props & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  side?: "left" | "right";
}) {
  const container = React.useRef<HTMLDivElement>(null);
  const [panelElement, setPanelElement] = React.useState<HTMLDivElement | null>(
    null,
  );
  const [fullScreen, setFullScreen] = React.useState(false);

  // Modality follows the actual configurable panel width, not the nav breakpoint.
  React.useLayoutEffect(() => {
    const element = panelElement;
    if (!open || !element) return;
    const observer = new ResizeObserver(() => {
      setFullScreen(
        element.offsetWidth >= document.documentElement.clientWidth,
      );
    });
    observer.observe(element);
    observer.observe(document.documentElement);
    return () => observer.disconnect();
  }, [open, panelElement]);

  return (
    <Dialog.Root
      open={open}
      onOpenChange={onOpenChange}
      modal={fullScreen}
      disablePointerDismissal
    >
      {/* Local portal preserves PageLayout's sizing variables. No backdrop. */}
      <div ref={container} />
      <Dialog.Portal container={container}>
        <Dialog.Popup
          ref={setPanelElement}
          data-slot="page-aside"
          aria-modal={fullScreen || undefined}
          className={cn(
            "fixed top-0 z-40 h-dvh w-[min(var(--aside-w),100dvw)] border-0 bg-background shadow-lg outline-none transition-transform duration-200 will-change-transform",
            side === "right"
              ? "right-0 border-l data-starting-style:translate-x-full data-ending-style:translate-x-full"
              : "left-0 border-r data-starting-style:-translate-x-full data-ending-style:-translate-x-full",
            className,
          )}
          {...props}
        >
          <div className="flex h-full flex-col">
            <div className="min-h-0 flex-1 overflow-auto">{children}</div>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export const DetailPanelClose = Dialog.Close;
