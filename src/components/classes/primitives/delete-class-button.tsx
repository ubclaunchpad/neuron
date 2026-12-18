import { clientApi } from "@/trpc/client";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { WithPermission } from "../../utils/with-permission";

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
  const apiUtils = clientApi.useUtils();
  const { mutate: deleteClass, isPending } = clientApi.class.delete.useMutation(
    {
      onSuccess: (_, { classId }) => {
        void onSuccess?.();
        apiUtils.class.byId.setData({ classId }, undefined);
        void apiUtils.class.byId.invalidate(
          { classId },
          { refetchType: "none" },
        );
        void apiUtils.class.list.invalidate();
      },
    },
  );

  return (
    <WithPermission permissions={{ permission: { classes: ["delete"] } }}>
      <ConfirmDialog
        title={`Delete “${classLabel}”?`}
        description="This will permanently delete this class, including its schedules, shifts, assignments, and coverage requests. This action cannot be undone."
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
            if (!event.defaultPrevented) deleteClass({ classId });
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
