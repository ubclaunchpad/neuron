import { useModal } from "@ebay/nice-modal-react";

/**
 * Connects a dialog to its NiceModal. It can't be dismissed while `busy`, and it
 * unmounts once closed so the next open starts from fresh state. `onDismiss` is
 * for a caller awaiting the modal. An answer given before closing wins.
 */
export function useModalDialog(busy = false, onDismiss?: () => void) {
  const modal = useModal();
  return {
    open: modal.visible,
    onOpenChange: (open: boolean) => {
      if (open || busy) return;
      onDismiss?.();
      void modal.hide();
    },
    onOpenChangeComplete: (open: boolean) => {
      if (!open) modal.remove();
    },
  };
}
