"use client";

import * as React from "react";

import { Button } from "@/components/ui/button";
import {
  useConfirmableTrigger,
  type ConfirmProps,
} from "@/components/ui/confirm-dialog";
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
} from "@/components/ui/popover";
import type { Popover as PopoverPrimitive } from "@base-ui/react/popover";

/**
 * Lightweight confirmation anchored to its trigger. Use it inside dialogs and
 * for inline row actions, where a second modal would be heavy. Focus starts on
 * Cancel, so Enter never confirms by accident.
 */
export function ConfirmPopover({
  children,
  title,
  description,
  confirmLabel = "Yes",
  cancelLabel = "Cancel",
  confirmVariant = "default",
}: ConfirmProps) {
  const { trigger, triggerRef, open, setOpen, confirm } = useConfirmableTrigger(
    children,
    (open) => ({
      "aria-haspopup": "dialog",
      "aria-expanded": open,
    }),
  );
  const cancelRef = React.useRef<HTMLButtonElement>(null);
  const confirmRef = React.useRef<HTMLButtonElement>(null);
  // Clicking elsewhere hands focus to whatever was clicked; only keyboard and
  // in-popover dismissals return it to the trigger.
  const [restoreFocus, setRestoreFocus] = React.useState(true);

  const onOpenChange = (
    next: boolean,
    { reason, event }: PopoverPrimitive.Root.ChangeEventDetails,
  ) => {
    const target = event.target;
    // Pressing the trigger is "outside" the popup; let its click toggle
    // instead, or the popover would close on press and reopen on click.
    if (
      !next &&
      reason === "outside-press" &&
      target instanceof Node &&
      triggerRef.current?.contains(target)
    ) {
      return;
    }
    setRestoreFocus(reason !== "outside-press");
    setOpen(next);
  };

  return (
    <>
      {trigger}
      <Popover open={open} onOpenChange={onOpenChange}>
        <PopoverContent
          anchor={triggerRef}
          side="top"
          className="w-64"
          // No PopoverTrigger owns this popover, so focus is routed by hand:
          // into Cancel on open, back to the trigger on close.
          initialFocus={cancelRef}
          finalFocus={restoreFocus ? triggerRef : false}
          // Base UI's focus guards need a PopoverTrigger to find their way back,
          // so Tab would fall off onto the page body. Cycle the two buttons.
          onKeyDown={(event) => {
            // React bubbles keys through the portal to any enclosing menu,
            // whose arrow and typeahead handling would pull focus out. Escape
            // still reaches Base UI so it closes only this popover.
            if (event.key !== "Escape") event.stopPropagation();
            if (event.key !== "Tab") return;
            event.preventDefault();
            const next =
              event.target === cancelRef.current ? confirmRef : cancelRef;
            next.current?.focus();
          }}
        >
          <div className="flex flex-col gap-3">
            <PopoverHeader>
              <PopoverTitle>{title}</PopoverTitle>
              <PopoverDescription>{description}</PopoverDescription>
            </PopoverHeader>
            <div className="flex justify-end gap-2">
              <Button
                ref={cancelRef}
                variant="outline"
                size="sm"
                onClick={() => {
                  setRestoreFocus(true);
                  setOpen(false);
                }}
              >
                {cancelLabel}
              </Button>
              <Button
                ref={confirmRef}
                variant={confirmVariant}
                size="sm"
                onClick={() => {
                  setRestoreFocus(true);
                  setOpen(false);
                  confirm();
                }}
              >
                {confirmLabel}
              </Button>
            </div>
          </div>
        </PopoverContent>
      </Popover>
    </>
  );
}
