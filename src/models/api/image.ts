import { z } from "zod";

export const GetPresignedUrlInput = z.object({
  fileExtension: z.string(),
});
