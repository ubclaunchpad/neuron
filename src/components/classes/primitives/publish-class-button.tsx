import { toast } from "sonner";
import { useRefreshClassQueries } from "../use-refresh-class-queries";
import { DisabledPublishButton } from "./disabled-publish-button";
import { clientApi } from "@/trpc/client";
import { CircleCheck, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { WithPermission } from "../../utils/with-permission";

export function PublishClassButton({
  className,
  classId,
  published = false,
  hasSchedules,
  onSuccess,
  ...props
}: Omit<React.ComponentProps<typeof Button>, "children"> & {
  classId: string;
  published?: boolean;
  hasSchedules: boolean;
  onSuccess?: () => void | Promise<void>;
}) {
  const label = (
    <>
      <Send />
      <span className={props.size?.startsWith("icon") ? "sr-only" : undefined}>
        Publish
      </span>
    </>
  );
  const refresh = useRefreshClassQueries();
  const { mutate: publishClass, isPending } =
    clientApi.class.publish.useMutation({
      onSuccess: async () => {
        await refresh();
        toast.success("Class published.");
        await onSuccess?.();
      },
    });

  return (
    <WithPermission permissions={{ permission: { classes: ["create"] } }}>
      {!published && !hasSchedules ? (
        <DisabledPublishButton size={props.size} className={className}>
          {label}
        </DisabledPublishButton>
      ) : (
        <Button
          {...props}
          className={className}
          onClick={() => publishClass({ classId })}
          pending={isPending || props.pending}
          disabled={published || props.disabled}
        >
          {published && <CircleCheck />}
          <span
            className={
              published && props.size?.startsWith("icon")
                ? "sr-only"
                : "contents"
            }
          >
            {published ? "Published" : label}
          </span>
        </Button>
      )}
    </WithPermission>
  );
}
