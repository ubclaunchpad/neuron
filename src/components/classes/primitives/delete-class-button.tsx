import { getQueryKey } from "@trpc/react-query";
import { SHIFT_RANGE_KEY } from "@/components/schedule/hooks/use-shift-range";
import { clientApi } from "@/trpc/client";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { WithPermission } from "../../utils/with-permission";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

export function useDeleteClass() {
  const utils = clientApi.useUtils();
  const queryClient = useQueryClient();
  return clientApi.class.delete.useMutation({
    onSuccess: (_, { classId }) => {
      toast.success("Class deleted");
      const queryKey = getQueryKey(clientApi.class.byId, { classId }, "query");
      // The aside's URL selection clears asynchronously. Keep its active query
      // stable until it closes, and make future visits fetch fresh data.
      void queryClient.cancelQueries({ queryKey, exact: true });
      void queryClient.invalidateQueries({
        queryKey,
        exact: true,
        refetchType: "none",
      });
      queryClient.removeQueries({ queryKey, exact: true, type: "inactive" });
      void utils.class.list.invalidate();
      void utils.class.forSelect.invalidate();
      void utils.shift.invalidate();
      void utils.coverage.invalidate();
      void queryClient.invalidateQueries({ queryKey: [SHIFT_RANGE_KEY] });
    },
  });
}

export function DeleteClassButton({
  className,
  classId,
  classLabel,
  onSuccess,
  ...props
}: Omit<React.ComponentProps<typeof Button>, "children" | "variant"> & {
  classId: string;
  classLabel: string;
  onSuccess?: () => void | Promise<void>;
}) {
  const { mutate: deleteClass, isPending } = useDeleteClass();
  return (
    <WithPermission permissions={{ permission: { classes: ["delete"] } }}>
      <ConfirmDialog
        title={`Delete “${classLabel}”?`}
        description="This will permanently delete this class, including its draft schedules and assignments. This action cannot be undone."
        confirmLabel="Delete class"
        cancelLabel="Keep class"
        confirmVariant="destructive"
      >
        <Button
          {...props}
          variant={
            props.size?.startsWith("icon")
              ? "ghost-muted"
              : "destructive-outline"
          }
          className={className}
          pending={isPending}
          onClick={(event) => {
            props.onClick?.(event);
            if (!event.defaultPrevented)
              deleteClass({ classId }, { onSuccess: () => void onSuccess?.() });
          }}
        >
          <Trash2 />
          <span
            className={props.size?.startsWith("icon") ? "sr-only" : "contents"}
          >
            Delete
          </span>
        </Button>
      </ConfirmDialog>
    </WithPermission>
  );
}
