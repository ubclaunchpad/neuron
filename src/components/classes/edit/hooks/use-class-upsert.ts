import NiceModal from "@ebay/nice-modal-react";
import { ReviewShifts } from "../../review-shifts";
import type { CreateClassInput, UpdateClassInput } from "@/models/api/class";
import type { SingleClass } from "@/models/class";
import { useRefreshClassQueries } from "../../use-refresh-class-queries";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import type { ClassFormValues } from "../schema";
import { useImageUpload } from "@/hooks/use-image-upload";
import { useClassMutations } from "./use-class-mutations";
import { useRouter } from "next/navigation";
import {
  GENERIC_ERROR_MESSAGE,
  getUserFacingErrorMessage,
} from "@/trpc/error-message";

export function useClassUpsert({
  editingClass,
  termId,
}: {
  editingClass?: SingleClass;
  termId?: string;
}) {
  const refresh = useRefreshClassQueries();
  const inFlight = useRef(false);
  const [pending, setPending] = useState<"save" | "publish" | null>(null);
  const [isSaved, setIsSaved] = useState(false);
  const router = useRouter();

  // Navigate after the editor has removed its unsaved-changes listeners.
  useEffect(() => {
    if (!isSaved) return;
    router.replace(
      termId ? `/classes?term=${encodeURIComponent(termId)}` : "/classes",
    );
  }, [isSaved, router, termId]);

  const { previewClass, createClass, updateClass, publishClass } =
    useClassMutations();
  const { uploadImage } = useImageUpload();

  const submitHandler = async (data: ClassFormValues): Promise<string> => {
    const payload = { ...data };

    if (data.image?.startsWith("blob:")) {
      payload.image = await uploadImage(data.image);
    } else if (data.image) {
      // The form holds a display URL; keep the model's storage key.
      payload.image = editingClass?.image;
    }

    if (editingClass) {
      await updateClass({
        id: editingClass.id,
        revision: editingClass.revision,
        ...payload,
      } satisfies UpdateClassInput);
      return editingClass.id;
    }

    if (!termId) throw new Error("Choose a term before saving this class.");

    return createClass({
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
  };

  const onSubmit = async (
    data: ClassFormValues,
    publish: boolean,
    dirty: boolean,
  ) => {
    // Two validation callbacks can finish before React commits the busy state.
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(publish ? "publish" : "save");
    let draftSaved = false;
    let reviewed: ClassFormValues["reviewed"];
    try {
      if (
        editingClass?.published &&
        (data.addedSchedules?.length ||
          data.endedSchedules?.length ||
          data.updatedSchedules?.length)
      ) {
        reviewed = await previewClass({
          ...data,
          id: editingClass.id,
          revision: editingClass.revision,
        });
        if (
          (reviewed.effectiveFrom ||
            reviewed.cancel.length ||
            reviewed.create.length ||
            reviewed.skipped.length) &&
          !(await NiceModal.show(ReviewShifts, { impact: reviewed }))
        ) {
          inFlight.current = false;
          setPending(null);
          return;
        }
      }
      const classId =
        editingClass && !dirty
          ? editingClass.id
          : await submitHandler(reviewed ? { ...data, reviewed } : data);
      if (publish) {
        draftSaved = dirty || !editingClass;
        await publishClass({ classId });
      }
      toast.success(
        publish
          ? "Class published."
          : editingClass?.published
            ? "Class saved."
            : "Draft saved.",
      );
    } catch (error) {
      // Prefer the editor's own fallbacks over the generic message.
      const message = getUserFacingErrorMessage(error).trim();
      const reason = message === GENERIC_ERROR_MESSAGE ? "" : message;
      if (!draftSaved) {
        inFlight.current = false;
        setPending(null);
        toast.error(
          reason ||
            (publish && !dirty
              ? "Couldn't publish the class. Try again."
              : "Couldn't save the class. Try again."),
        );
        return;
      }
      // The draft already exists. Retrying the create here would duplicate it.
      toast.error(
        "Draft saved, but it couldn't be published. Open the draft to try again.",
        { description: reason || undefined },
      );
    }
    setIsSaved(true);
    setPending(null);
    void refresh();
  };

  return { onSubmit, pending, isSaved };
}
