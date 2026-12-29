import { StringEnum } from "@/lib/base-enum";
import { createStringEnum } from "@/utils/typeUtils";
import { TemporalInstant } from "../extensions/Instant";
import { z } from "zod";
import { LocationTypeEnum } from "./class";
import { ListRequest, SortOrder } from "./common";

export const CoverageStatusEnum = z.enum([
  "open",
  "withdrawn",
  "resolved",
  "cancelled",
] as const);
export type CoverageStatus = z.infer<typeof CoverageStatusEnum>;
export const CoverageStatus = createStringEnum(CoverageStatusEnum);

export const CoverageInvolvementEnum = z.enum([
  "available",
  "covering",
  "my-requests",
] as const);
export type CoverageInvolvement = z.infer<typeof CoverageInvolvementEnum>;
export const CoverageInvolvement = createStringEnum(CoverageInvolvementEnum);

export const PreferredClassFilterEnum = z.enum(["only", "exclude"] as const);
export type PreferredClassFilter = z.infer<typeof PreferredClassFilterEnum>;

export const CoverageRequestCategoryEnum = z.enum([
  "emergency",
  "health",
  "conflict",
  "transportation",
  "other",
] as const);
export type CoverageRequestCategory = z.infer<
  typeof CoverageRequestCategoryEnum
>;
export const CoverageRequestCategory =
  StringEnum.createFromType<CoverageRequestCategory>({
    emergency: "Emergency",
    health: "Health",
    conflict: "Scheduling Conflict",
    transportation: "Transportation",
    other: "Other",
  });

export const CreateCoverageRequest = z.object({
  shiftId: z.uuid(),
  category: CoverageRequestCategoryEnum,
  details: z.string(),
  comments: z.string().optional(),
});
export type CreateCoverageRequest = z.infer<typeof CreateCoverageRequest>;

export const CoverageRequestIdInput = z.object({
  coverageRequestId: z.uuid(),
});

export const FillCoverageRequestInput = CoverageRequestIdInput.extend({
  /** The time the volunteer agreed to. The shift can move while they decide. */
  startAt: TemporalInstant,
  endAt: TemporalInstant,
});
export type FillCoverageRequestInput = z.infer<typeof FillCoverageRequestInput>;

export const ListCoverageRequestsInput = ListRequest.extend({
  status: CoverageStatusEnum.optional(),
  involvement: CoverageInvolvementEnum.optional(),
  from: TemporalInstant.optional(),
  to: TemporalInstant.optional(),
  upcomingOnly: z.boolean().optional(),
  /** Started, or no longer fillable because the requester checked in early. */
  pastOnly: z.boolean().optional(),
  publishedOnly: z.boolean().optional(),
  search: z.string().optional(),
  courseIds: z.array(z.uuid()).optional(),
  locationTypes: z.array(LocationTypeEnum).optional(),
  classCategories: z.array(z.string()).optional(),
  // Volunteer-scoped filters (bound to currentUser.id on the server)
  preferredClasses: PreferredClassFilterEnum.optional(),
  excludeConflicts: z.boolean().optional(),
  matchesAvailability: z.boolean().optional(),
  // Admin-only filters (enforced on the server)
  categories: z.array(CoverageRequestCategoryEnum).optional(),
  requestingVolunteerIds: z.array(z.uuid()).optional(),
  coveringVolunteerIds: z.array(z.uuid()).optional(),
  sortOrder: SortOrder.default("desc"),
});
export type ListCoverageRequestsInput = z.input<
  typeof ListCoverageRequestsInput
>;
