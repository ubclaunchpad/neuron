import { z } from "zod";

export const UpdateVolunteerProfileInput = z.object({
  preferredName: z.string().optional(),
  bio: z.string().optional(),
  pronouns: z.string().optional(),
  phoneNumber: z.string().optional(),
  city: z.string().optional(),
  province: z.string().optional(),
});
