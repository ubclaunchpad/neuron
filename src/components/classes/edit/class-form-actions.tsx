import { useIsMutating } from "@tanstack/react-query";
import { getMutationKey } from "@trpc/react-query";
import { clientApi } from "@/trpc/client";
import { DisabledPublishButton } from "../primitives/disabled-publish-button";
import { useFormState, useWatch } from "react-hook-form";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { SimpleTooltip } from "@/components/ui/tooltip";
import { WithPermission } from "@/components/utils/with-permission";
import { DeleteClassButton } from "../primitives/delete-class-button";
import { useClassForm } from "./class-form-provider";

export function ClassFormActions({
  pending,
  isSaved,
}: {
  isSaved: boolean;
  pending: "save" | "publish" | null;
}) {
  const {
    form: { control },
    editingClass,
  } = useClassForm();
  const router = useRouter();
  const { isDirty, defaultValues, isSubmitting } = useFormState({ control });
  const hasSchedules = useWatch({
    control,
    name: "schedules",
    compute: (schedules) => schedules.length > 0,
  });
  const publishLabel = editingClass && !isDirty ? "Publish" : "Save & publish";
  const deleting =
    useIsMutating({ mutationKey: getMutationKey(clientApi.class.delete) }) > 0;
  const busy = deleting || isSaved || isSubmitting || pending !== null;
  return (
    <div className="self-justify-end ml-auto flex flex-wrap items-center justify-end gap-2">
      {editingClass && !editingClass.published && (
        <SimpleTooltip content="Delete class">
          <DeleteClassButton
            size="icon-sm"
            classId={editingClass.id}
            classLabel={defaultValues?.name ?? "this class"}
            disabled={busy}
            onSuccess={() => router.push("/classes")}
            aria-label="Delete class"
          />
        </SimpleTooltip>
      )}
      <Button
        type="submit"
        size="sm"
        variant={editingClass?.published ? "default" : "outline"}
        pending={pending === "save"}
        disabled={busy || !isDirty}
      >
        {editingClass?.published ? "Save" : "Save draft"}
      </Button>
      {!editingClass?.published && (
        <WithPermission permissions={{ permission: { classes: ["create"] } }}>
          {hasSchedules ? (
            <Button
              type="submit"
              name="intent"
              value="publish"
              size="sm"
              pending={pending === "publish"}
              disabled={busy}
            >
              {publishLabel}
            </Button>
          ) : (
            <DisabledPublishButton size="sm">
              {publishLabel}
            </DisabledPublishButton>
          )}
        </WithPermission>
      )}
    </div>
  );
}
