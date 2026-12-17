import { SimpleTooltip } from "@/components/ui/tooltip";
import { DeleteClassButton } from "@/components/classes/primitives/delete-class-button";
import { Button } from "@/components/ui/button";
import {
  ButtonGroup,
  ButtonGroupSeparator,
} from "@/components/ui/button-group";
import ClassIcon from "@public/assets/icons/nav/classes.svg";
import { PublishClassButton } from "../primitives/publish-class-button";
import { useClassForm } from "./class-form-provider";
import { useFormState } from "react-hook-form";
import { useRouter } from "next/navigation";

export function ClassFormActions({
  isPending,
  onSaveAndPublish,
}: {
  isPending: boolean;
  onSaveAndPublish: () => void;
}) {
  const {
    form: { control },
    isClassPublished,
    isEditing,
    editingClassId,
  } = useClassForm();
  const router = useRouter();
  const { isDirty, defaultValues } = useFormState({ control });
  const classLabel = defaultValues?.name ?? "this class";

  const canPublish = !isEditing || !isClassPublished;
  const showSaveAndPublish = canPublish && isDirty;
  const showPublishOnlyButton = !showSaveAndPublish;

  return (
    <ButtonGroup className="self-justify-end">
      <ButtonGroup>
        {showSaveAndPublish && (
          <SimpleTooltip content={"Save and publish"}>
            <Button
              type="submit"
              variant="outline"
              size="icon-sm"
              pending={isPending}
              onClick={onSaveAndPublish}
              aria-label={"Save and publish"}
            >
              <ClassIcon className="scale-90" />
              <span className="sr-only">Save and publish</span>
            </Button>
          </SimpleTooltip>
        )}
        {showPublishOnlyButton && (
          <SimpleTooltip content={isClassPublished ? "Published" : "Publish"}>
            <PublishClassButton
              variant="outline"
              size="icon-sm"
              pending={isPending}
              published={isClassPublished}
              classId={editingClassId!}
              aria-label={isClassPublished ? "Published" : "Publish"}
            ></PublishClassButton>
          </SimpleTooltip>
        )}
        {isEditing && (
          <SimpleTooltip content={"Delete"}>
            <DeleteClassButton
              size="icon-sm"
              classId={editingClassId!}
              classLabel={classLabel}
              onSuccess={() => router.push("/classes")}
              aria-label={"Delete"}
            ></DeleteClassButton>
          </SimpleTooltip>
        )}
      </ButtonGroup>
      <ButtonGroupSeparator />
      <ButtonGroup>
        <Button type="submit" size="sm" pending={isPending} disabled={!isDirty}>
          Save
        </Button>
      </ButtonGroup>
    </ButtonGroup>
  );
}
