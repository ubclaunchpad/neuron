import { clientApi } from "@/trpc/client";
import ClassIcon from "@public/assets/icons/nav/classes.svg";
import { CircleCheck } from "lucide-react";
import { Button } from "../../primitives/button";
import { WithPermission } from "../../utils/with-permission";

export function usePublishClass(onSuccess?: () => void | Promise<void>) {
  const apiUtils = clientApi.useUtils();
  const { mutate, isPending } = clientApi.class.publish.useMutation({
    onSuccess: (_, { classId }) => {
      void apiUtils.class.byId.invalidate({ classId });
      void apiUtils.class.list.invalidate();
      void onSuccess?.();
    },
  });
  return { publish: (classId: string) => mutate({ classId }), isPending };
}

export function PublishClassButton({
  className,
  classId,
  published = false,
  onSuccess,
  ...props
}: Omit<React.ComponentProps<typeof Button>, "children"> & {
  classId: string;
  published?: boolean;
  onSuccess?: () => void | Promise<void>;
}) {
  const { publish, isPending } = usePublishClass(onSuccess);

  return (
    <WithPermission permissions={{ permission: { classes: ["create"] } }}>
      <Button
        onClick={() => publish(classId)}
        startIcon={
          published ? <CircleCheck /> : <ClassIcon className="scale-90" />
        }
        pending={isPending}
        disabled={published}
        {...props}
      >
        {published ? "Published" : "Publish"}
      </Button>
    </WithPermission>
  );
}
