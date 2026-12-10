import { isClassImageReferenced } from "@/server/services/entity/classQueries";
import { isUserImageReferenced } from "@/server/services/entity/userQueries";
import type { RegisteredJob } from "../types";

export const DELETE_IMAGE_JOB_NAME = "jobs.delete-image" as const;

export interface DeleteImagePayload {
  imageKey: string;
}

export const deleteImageJob: RegisteredJob<DeleteImagePayload> = {
  name: DELETE_IMAGE_JOB_NAME,
  retryOpts: {
    retryLimit: 8,
    retryDelay: 60,
    retryBackoff: true,
  },
  handler: async (payload, { cradle }) => {
    const imageKey = payload?.imageKey;
    if (typeof imageKey !== "string" || !imageKey.trim()) {
      return;
    }

    if (
      (await isClassImageReferenced(cradle.db, imageKey)) ||
      (await isUserImageReferenced(cradle.db, imageKey))
    ) {
      return;
    }

    await cradle.imageService.deleteImage(imageKey);
  },
};
