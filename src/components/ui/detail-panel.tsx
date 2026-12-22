"use client";

import * as React from "react";
import { Dialog } from "@base-ui/react/dialog";
import { cn } from "@/lib/utils";

const DetailPanelContext = React.createContext<{
  panel: React.RefObject<HTMLDivElement | null>;
  close: React.RefObject<HTMLButtonElement | null>;
  returnFocusFor: (
    trigger: HTMLElement,
  ) => (committed?: boolean) => HTMLElement | null;
  returnToPageOnClose: () => HTMLElement | null;
  beginNavigation: (direction: number) => void;
  restoreNavigation: (
    previous: HTMLButtonElement | null,
    next: HTMLButtonElement | null,
  ) => void;
} | null>(null);

/** Optional because action controls also appear outside detail panels. */
export function useDetailPanel() {
  return React.useContext(DetailPanelContext);
}

export function DetailPanel({
  open,
  onOpenChange,
  side = "right",
  className,
  children,
  fallbackFocus,
  selectionKey,
  ...props
}: Dialog.Popup.Props & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  side?: "left" | "right";
  fallbackFocus?: () => HTMLElement | null;
  selectionKey?: string | null;
}) {
  const container = React.useRef<HTMLDivElement>(null);
  const panel = React.useRef<HTMLDivElement>(null);
  const [panelElement, setPanelElement] = React.useState<HTMLDivElement | null>(
    null,
  );
  const attachPanel = React.useCallback((element: HTMLDivElement | null) => {
    panel.current = element;
    setPanelElement(element);
  }, []);
  const close = React.useRef<HTMLButtonElement>(null);
  const opener = React.useRef<Element | null>(null);
  const openerWillDisappear = React.useRef(false);
  const navigation = React.useRef<number | null>(null);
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

  const wasOpen = React.useRef(false);
  React.useLayoutEffect(() => {
    const changedWhileOpen = open && wasOpen.current;
    wasOpen.current = open;
    if (!changedWhileOpen) return;
    const active = document.activeElement;
    // Selecting another row on desktop should bring its details into focus.
    // Leave portalled child dialogs alone while they own the interaction.
    if (!active?.closest('[role="dialog"], [role="alertdialog"]')) {
      navigation.current = null;
      panel.current?.focus({ preventScroll: true });
    }
  }, [open, selectionKey]);

  return (
    <DetailPanelContext.Provider
      value={{
        panel,
        close,
        // Successful mutations may remove their opener after the dialog closes.
        returnFocusFor(trigger) {
          return (committed) =>
            committed === true || !trigger.isConnected
              ? (close.current ?? panel.current)
              : trigger;
        },
        returnToPageOnClose() {
          openerWillDisappear.current = true;
          return fallbackFocus?.() ?? null;
        },
        beginNavigation(direction) {
          navigation.current = direction;
          panel.current?.focus({ preventScroll: true });
        },
        restoreNavigation(previous, next) {
          const direction = navigation.current;
          if (direction === null) return;
          navigation.current = null;
          if (document.activeElement !== panel.current) return;
          const preferred = direction < 0 ? previous : next;
          const alternative = direction < 0 ? next : previous;
          const target = !preferred?.disabled ? preferred : alternative;
          (target && !target.disabled ? target : close.current)?.focus({
            preventScroll: true,
          });
        },
      }}
    >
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
            ref={attachPanel}
            data-slot="page-aside"
            aria-modal={fullScreen || undefined}
            initialFocus={() => {
              opener.current = document.activeElement;
              navigation.current = null;
              openerWillDisappear.current = false;
              return panel.current;
            }}
            finalFocus={() => {
              return !openerWillDisappear.current &&
                opener.current?.isConnected &&
                opener.current !== document.body
                ? true
                : (fallbackFocus?.() ?? true);
            }}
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
    </DetailPanelContext.Provider>
  );
}

export function DetailPanelClose(props: Dialog.Close.Props) {
  const detail = useDetailPanel();
  return <Dialog.Close ref={detail?.close} {...props} />;
}
