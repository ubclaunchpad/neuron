import { z } from "zod";

export const SortOrder = z.enum(["asc", "desc"]);
export type SortOrder = z.infer<typeof SortOrder>;

export const ListRequest = z.object({
  perPage: z.number().int().positive().max(100).default(20),
  cursor: z.number().nullish(),
});
export type ListRequest = z.input<typeof ListRequest>;

export const ListRequestWithSearch = ListRequest.extend({
  search: z.string().optional(),
});
export type ListRequestWithSearch = z.infer<typeof ListRequestWithSearch>;
