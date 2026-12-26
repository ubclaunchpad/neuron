import { useModal } from "@ebay/nice-modal-react";

/**
 * Connects a dialog to its NiceModal. It can't be dismissed while `busy`, and it
 * unmounts once closed so the next open starts from fresh state.
 */
export function useModalDialog(busy = false) {
  const modal = useModal();
  return {
    open: modal.visible,
    onOpenChange: (open: boolean) => {
      if (!open && !busy) void modal.hide();
    },
    onOpenChangeComplete: (open: boolean) => {
      if (!open) modal.remove();
    },
  };
}
