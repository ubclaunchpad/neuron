"use client";

import { useModal } from "@ebay/nice-modal-react";
import type { ComponentProps, ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FieldGroup } from "@/components/ui/field";

/** A short form in a NiceModal. It stays mounted, so closing it keeps its input. */
export function FormDialog({
  title,
  description,
  submitButton,
  isSubmitting,
  onSubmit,
  children,
}: {
  title: string;
  description: string;
  submitButton: ReactNode;
  isSubmitting: boolean;
  onSubmit: ComponentProps<"form">["onSubmit"];
  children: ReactNode;
}) {
  const modal = useModal();
  return (
    <Dialog
      open={modal.visible}
      onOpenChange={(open) => (open ? modal.show() : modal.hide())}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        <form className="flex flex-col gap-6" onSubmit={onSubmit}>
          <FieldGroup>{children}</FieldGroup>

          <DialogFooter>
            <DialogClose
              render={
                <Button variant="outline" size="sm" disabled={isSubmitting} />
              }
            >
              Cancel
            </DialogClose>
            {submitButton}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
