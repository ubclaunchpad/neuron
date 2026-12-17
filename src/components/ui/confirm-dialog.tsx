"use client";

import * as React from "react";
import { useRender } from "@base-ui/react/use-render";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import type { Button } from "@/components/ui/button";

type ConfirmableChildProps = {
  onClick?: React.MouseEventHandler<HTMLElement>;
  ref?: React.Ref<HTMLElement>;
};

export type ConfirmProps = {
  children: React.ReactElement<ConfirmableChildProps>;
  title: React.ReactNode;
  description: React.ReactNode;
  confirmLabel?: React.ReactNode;
  cancelLabel?: React.ReactNode;
  confirmVariant?: React.ComponentProps<typeof Button>["variant"];
};

type BaseUIClickEvent = React.MouseEvent<HTMLElement> & {
  preventBaseUIHandler?: () => void;
};

/**
 * Intercepts a child's click and re-dispatches a fresh click only after the
 * user confirms. Re-dispatching preserves the child's original click handler,
 * default browser behavior, and normal event bubbling. Shared by the dialog
 * and popover confirmations so they differ only in surface.
 */
export function useConfirmableTrigger(
  children: React.ReactElement<ConfirmableChildProps>,
  /** Extra props for the trigger, e.g. ARIA state derived from `open`. */
  getTriggerProps?: (open: boolean) => Record<string, unknown>,
) {
  const [open, setOpen] = React.useState(false);
  const triggerRef = React.useRef<HTMLElement>(null);
  const replayingClickRef = React.useRef(false);
  const originalOnClick = children.props.onClick;
  const handleChildClick = React.useCallback(
    (event: BaseUIClickEvent) => {
      if (replayingClickRef.current) {
        replayingClickRef.current = false;
        originalOnClick?.(event);
        return;
      }

      event.preventDefault();
      event.stopPropagation();
      event.nativeEvent.stopImmediatePropagation();
      event.preventBaseUIHandler?.();
      // Toggles, so pressing the trigger again dismisses a popover.
      setOpen((current) => !current);
    },
    [originalOnClick],
  );

  const confirm = React.useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;

    replayingClickRef.current = true;
    trigger.click();

    // A disabled element does not dispatch a click.
    replayingClickRef.current = false;
  }, []);

  // Base UI merges the child's ref, including React 19 callback cleanup.
  const trigger = useRender({
    render: React.cloneElement(children, {
      ...getTriggerProps?.(open),
      onClick: handleChildClick,
    }),
    ref: triggerRef,
  });

  return { trigger, triggerRef, open, setOpen, confirm };
}

/** Blocking confirmation for page-level actions. Inside a dialog, prefer
 * ConfirmPopover so confirmations don't stack a second dialog. */
export function ConfirmDialog({
  children,
  title,
  description,
  confirmLabel = "Yes",
  cancelLabel = "No",
  confirmVariant = "default",
}: ConfirmProps) {
  const { trigger, open, setOpen, confirm } = useConfirmableTrigger(children);

  return (
    <>
      {trigger}
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{title}</AlertDialogTitle>
            <AlertDialogDescription>{description}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{cancelLabel}</AlertDialogCancel>
            <AlertDialogAction variant={confirmVariant} onClick={confirm}>
              {confirmLabel}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
