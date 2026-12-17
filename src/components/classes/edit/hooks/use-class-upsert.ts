import type { CreateClassInput, UpdateClassInput } from "@/models/api/class";
import type { SingleClass } from "@/models/class";
import type { Term } from "@/models/term";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import type { ClassFormValues } from "../schema";
import { useImageUpload } from "@/hooks/use-image-upload";
import { useClassMutations } from "./use-class-mutations";
import { useRouter } from "next/navigation";

export function useClassUpsert({
  isEditing,
  editingClass,
  currentTerm,
  queryTermId,
}: {
  isEditing: boolean;
  editingClass?: SingleClass;
  currentTerm?: Term;
  queryTermId: string | null;
}) {
  const [pending, setPending] = useState<"save" | "publish" | null>(null);
  const [isSaved, setIsSaved] = useState(false);
  const router = useRouter();

  // Navigate after the editor has removed its unsaved-changes listeners.
  useEffect(() => {
    if (!isSaved) return;
    if (window.history.length > 1) router.back();
    else router.replace("/classes");
  }, [isSaved, router]);

  const { createClass, updateClass, publishClass } = useClassMutations();
  const { uploadImage } = useImageUpload();

  const submitHandler = async (data: ClassFormValues): Promise<string> => {
    const payload = { ...data };

    // Handle image upload
    if (data.image) {
      payload.image = await uploadImage(data.image);
    }

    if (isEditing) {
      await updateClass({
        id: editingClass!.id,
        ...payload,
      } satisfies UpdateClassInput);
      return editingClass!.id;
    }

    const termId =
      !queryTermId || queryTermId === "current" ? currentTerm!.id : queryTermId;

    const createdId = await createClass({
      termId,
      name: payload.name!,
      lowerLevel: payload.lowerLevel ?? null,
      upperLevel: payload.upperLevel ?? null,
      category: payload.category!,
      subcategory: payload.subcategory ?? undefined,
      image: payload.image ?? undefined,
      description: payload.description ?? undefined,
      location: payload.location ?? undefined,
      locationType: payload.locationType ?? undefined,
      schedules: payload.addedSchedules,
    } satisfies CreateClassInput);

    return createdId;
  };

  const onSubmit = async (
    data: ClassFormValues,
    publish: boolean,
    dirty: boolean,
  ) => {
    if (isSaved || pending) return;
    setPending(publish ? "publish" : "save");
    try {
      const classId =
        editingClass && !dirty ? editingClass.id : await submitHandler(data);
      if (publish) {
        try {
          await publishClass({ classId });
        } catch {
          toast.error(
            dirty
              ? "Draft saved, but publishing failed. Reopen the draft to retry."
              : "Publishing failed. Try again.",
          );
          if (!dirty) return;
          // Leave the saved draft just as Save draft does, avoiding duplicate creates on retry.
          setIsSaved(true);
          return;
        }
      }
      toast.success(
        publish
          ? "Class published."
          : editingClass?.published
            ? "Class saved."
            : "Draft saved.",
      );
      setIsSaved(true);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to save class.");
    } finally {
      setPending(null);
    }
  };

  return { onSubmit, pending, isSaved };
}
