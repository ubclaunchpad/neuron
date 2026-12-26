import type { ListRequestWithSearch } from "@/models/api/common";
import type {
  UpdateVolunteerAvailabilityInput,
  UpdateVolunteerProfileInput,
} from "@/models/api/volunteer";
import type { ListResponse } from "@/models/list-response";
import { buildVolunteer, type Volunteer } from "@/models/volunteer";
import { type Drizzle } from "@/server/db";
import { NeuronError, NeuronErrorCodes } from "@/server/errors/neuron-error";
import {
  buildSearchCondition,
  buildSimilarityExpression,
  getPagination,
} from "@/utils/searchUtils";
import {
  and,
  asc,
  desc,
  eq,
  getViewSelectedFields,
  inArray,
  sql,
} from "drizzle-orm";
import type { z } from "zod";
import { course, term } from "../../db/schema/course";
import {
  coursePreference,
  volunteer,
  volunteerUserView,
} from "../../db/schema/user";

export interface IVolunteerService {
  getVolunteersForRequest(
    listRequest: ListRequestWithSearch,
  ): Promise<ListResponse<Volunteer>>;
  getVolunteers(ids: string[]): Promise<Volunteer[]>;
  getVolunteer(id: string): Promise<Volunteer>;
  setClassPreference(
    volunteerUserId: string,
    classId: string,
    preferred: boolean,
  ): Promise<void>;
  getClassPreference(
    volunteerUserId: string,
    classId: string,
  ): Promise<{ preferred: boolean }>;
  updateVolunteerProfile(
    volunteerUserId: string,
    input: z.infer<typeof UpdateVolunteerProfileInput>,
  ): Promise<void>;
  updateVolunteerAvailability(
    volunteerUserId: string,
    input: z.infer<typeof UpdateVolunteerAvailabilityInput>,
  ): Promise<void>;
  getVolunteersForExport(search?: string): Promise<Volunteer[]>;
}

export class VolunteerService implements IVolunteerService {
  private readonly db: Drizzle;

  private static readonly SEARCH_FIELDS = [
    volunteerUserView.name,
    volunteerUserView.preferredName,
    volunteerUserView.lastName,
    volunteerUserView.email,
  ];

  constructor({ db }: { db: Drizzle }) {
    this.db = db;
  }

  private getSearchParams(search?: string) {
    const queryInput = search?.trim();
    const hasQuery = !!queryInput;
    const fields = VolunteerService.SEARCH_FIELDS;

    const similarity = hasQuery
      ? buildSimilarityExpression(fields, queryInput)
      : undefined;

    const condition = hasQuery
      ? buildSearchCondition(fields, queryInput)
      : undefined;

    return { hasQuery, similarity, condition };
  }

  async getVolunteersForRequest(
    listRequest: ListRequestWithSearch,
  ): Promise<ListResponse<Volunteer>> {
    const { perPage, offset } = getPagination(listRequest);
    const { hasQuery, similarity, condition } = this.getSearchParams(
      listRequest.search,
    );

    const baseSelect = {
      count: sql<number>`count(*) over()`.mapWith(Number),
      ...getViewSelectedFields(volunteerUserView),
    } as const;

    const selectShape = hasQuery
      ? { ...baseSelect, similarity: similarity! }
      : baseSelect;

    let builder = this.db
      .select(selectShape)
      .from(volunteerUserView)
      .$dynamic();

    if (hasQuery) {
      builder = builder
        .where(condition)
        .orderBy(desc(similarity!), asc(volunteerUserView.id));
    } else {
      builder = builder.orderBy(
        asc(volunteerUserView.lastName),
        asc(volunteerUserView.name),
        asc(volunteerUserView.id),
      );
    }

    const rows = await builder.limit(perPage).offset(offset).execute();

    const total = rows[0]?.count ?? 0;
    const loadedSoFar = offset + rows.length;
    const nextCursor = loadedSoFar < total ? loadedSoFar : null;

    return {
      data: rows.map((d) => buildVolunteer(d)),
      total,
      nextCursor,
    };
  }

  async getVolunteers(ids: string[]): Promise<Volunteer[]> {
    if (ids.length === 0) return [];

    const data = await this.db
      .select()
      .from(volunteerUserView)
      .where(inArray(volunteerUserView.id, ids));

    if (data.length !== ids.length) {
      const firstMissing = ids.find((id) => !data.some((d) => d.id === id));
      throw new NeuronError(
        `Could not find Volunteer with id ${firstMissing}`,
        NeuronErrorCodes.NOT_FOUND,
      );
    }

    return data.map((d) => buildVolunteer(d));
  }

  async getVolunteer(id: string): Promise<Volunteer> {
    return await this.getVolunteers([id]).then(([volunteer]) => volunteer!);
  }

  async setClassPreference(
    volunteerUserId: string,
    classId: string,
    preferred: boolean,
  ): Promise<void> {
    // These are idempotent, no need to error if value is already correct
    if (preferred) {
      const [visibleClass] = await this.db
        .select({ id: course.id })
        .from(course)
        .innerJoin(term, eq(course.termId, term.id))
        .where(
          and(
            eq(course.id, classId),
            eq(course.published, true),
            eq(term.published, true),
          ),
        )
        .limit(1);

      if (!visibleClass) {
        throw new NeuronError(
          `Could not find Class with id ${classId}`,
          NeuronErrorCodes.NOT_FOUND,
        );
      }

      await this.db
        .insert(coursePreference)
        .values({ volunteerUserId, courseId: classId })
        .onConflictDoNothing({
          target: [coursePreference.volunteerUserId, coursePreference.courseId],
        });
    } else {
      await this.db
        .delete(coursePreference)
        .where(
          and(
            eq(coursePreference.volunteerUserId, volunteerUserId),
            eq(coursePreference.courseId, classId),
          ),
        );
    }
  }

  async getClassPreference(
    volunteerUserId: string,
    classId: string,
  ): Promise<{ preferred: boolean }> {
    const result = await this.db
      .select()
      .from(coursePreference)
      .where(
        and(
          eq(coursePreference.volunteerUserId, volunteerUserId),
          eq(coursePreference.courseId, classId),
        ),
      );

    return { preferred: result.length > 0 };
  }

  async updateVolunteerProfile(
    volunteerUserId: string,
    input: z.infer<typeof UpdateVolunteerProfileInput>,
  ): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [updatedVolunteer] = await tx
        .update(volunteer)
        .set(input)
        .where(eq(volunteer.userId, volunteerUserId))
        .returning({ userId: volunteer.userId });

      if (!updatedVolunteer) {
        throw new NeuronError(
          `Could not find volunteer with id ${volunteerUserId}`,
          NeuronErrorCodes.NOT_FOUND,
        );
      }
    });
  }

  async updateVolunteerAvailability(
    volunteerUserId: string,
    input: z.infer<typeof UpdateVolunteerAvailabilityInput>,
  ): Promise<void> {
    const [updated] = await this.db
      .update(volunteer)
      .set(input)
      .where(eq(volunteer.userId, volunteerUserId))
      .returning({ userId: volunteer.userId });

    if (!updated) {
      throw new NeuronError(
        `Could not find Volunteer with id ${volunteerUserId}`,
        NeuronErrorCodes.NOT_FOUND,
      );
    }
  }

  async getVolunteersForExport(search?: string): Promise<Volunteer[]> {
    const { hasQuery, similarity, condition } = this.getSearchParams(search);

    let builder = this.db
      .select(getViewSelectedFields(volunteerUserView))
      .from(volunteerUserView)
      .$dynamic();

    if (hasQuery) {
      builder = builder
        .where(condition)
        .orderBy(desc(similarity!), asc(volunteerUserView.id));
    } else {
      builder = builder.orderBy(
        asc(volunteerUserView.lastName),
        asc(volunteerUserView.name),
        asc(volunteerUserView.id),
      );
    }

    const rows = await builder.limit(5000).execute();
    return rows.map((d) => buildVolunteer(d));
  }
}
