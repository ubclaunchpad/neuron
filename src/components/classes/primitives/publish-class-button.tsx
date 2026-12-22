import { useDetailPanel } from "@/components/ui/detail-panel";
import { SimpleTooltip } from "@/components/ui/tooltip";
import { toast } from "sonner";
import { useRefreshClassQueries } from "../use-refresh-class-queries";
import { DisabledPublishButton } from "./disabled-publish-button";
import { clientApi } from "@/trpc/client";
import { CircleCheck, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { WithPermission } from "../../utils/with-permission";

export function PublishClassButton({
  classId,
  published,
  hasSchedules,
  onSuccess,
}: {
  classId: string;
  published: boolean;
  hasSchedules: boolean;
  onSuccess: () => void;
}) {
  const detail = useDetailPanel();
  const label = published ? "Published" : "Publish";
  const content = (
    <>
      {published ? <CircleCheck /> : <Send />}
      <span className="sr-only @sm:not-sr-only">{label}</span>
    </>
  );
  const refresh = useRefreshClassQueries();
  const utils = clientApi.useUtils();
  const { mutate: publishClass, isPending } =
    clientApi.class.publish.useMutation({
      onSuccess: () => {
        utils.class.byId.setData({ classId }, (prev) =>
          prev ? { ...prev, published: true } : prev,
        );
        onSuccess();
        toast.success("Class published.");
        void refresh();
      },
    });

  return (
    <WithPermission permissions={{ permission: { classes: ["create"] } }}>
      {!hasSchedules && !published ? (
        <DisabledPublishButton size="responsive-sm">
          {content}
        </DisabledPublishButton>
      ) : (
        <SimpleTooltip content={label}>
          <Button
            size="responsive-sm"
            pending={isPending && !published}
            disabled={published}
            onClick={() => {
              detail?.panel.current?.focus({ preventScroll: true });
              publishClass({ classId });
            }}
          >
            {content}
          </Button>
        </SimpleTooltip>
      )}
    </WithPermission>
  );
}
