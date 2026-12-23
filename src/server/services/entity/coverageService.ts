import {
  CoverageStatus,
  type CreateCoverageRequest,
  type ListCoverageRequestsInput,
} from "@/models/api/coverage";
import {
  buildCoverageRequest,
  getListCoverageRequestBase,
  getListCoverageRequestWithReason,
  type CoverageRequest,
  type ListCoverageRequestBase,
  type ListCoverageRequestWithReason,
} from "@/models/coverage";
import { hasPermission } from "@/lib/auth/extensions/permissions";
import { formatDate } from "@/server/lib/temporal";
import type { Role } from "@/models/interfaces";
import type { EmbeddedShift } from "@/models/shift";
import { buildUser } from "@/models/user";
import { getEmbeddedVolunteer } from "@/models/volunteer";
import type { ListResponse } from "@/models/list-response";
import type { Drizzle, Transaction } from "@/server/db";
import { isUniqueViolation } from "@/server/db/errors";
import { course, term } from "@/server/db/schema/course";
import {
  coverageRequest,
  instructorToSchedule,
  shift,
  type CoverageRequestDB,
} from "@/server/db/schema";
import { volunteerToSchedule } from "@/server/db/schema/schedule";
import { instructorUserView, user } from "@/server/db/schema/user";
import { NeuronError, NeuronErrorCodes } from "@/server/errors/neuron-error";
import { toMap, uniqueDefined } from "@/utils/arrayUtils";
import { getPagination } from "@/utils/searchUtils";
import {
  aliasedTable,
  asc,
  desc,
  and,
  eq,
  exists,
  not,
  getViewSelectedFields,
  gte,
  inArray,
  lte,
  notExists,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import type { IVolunteerService } from "./volunteerService";
import type { IShiftService } from "./shiftService";
import { getEffectiveShiftVolunteers } from "./shiftQueries";
import type { ICurrentSessionService } from "../currentSessionService";
import type { INotificationEventService } from "../notificationEventService";

import { requesterAttendanceQuery } from "./coverageQueries";

export interface ICoverageService {
  getCoverageRequestsForShift(shiftId: string): Promise<CoverageRequest[]>;
  listCoverageRequests(
    input: ListCoverageRequestsInput,
  ): Promise<
    ListResponse<ListCoverageRequestBase | ListCoverageRequestWithReason>
  >;
  getCoverageRequestById(
    id: string,
  ): Promise<ListCoverageRequestBase | ListCoverageRequestWithReason>;
  getCoverageRequestByIds(ids: string[]): Promise<CoverageRequest[]>;
  createCoverageRequest(
    requestingVolunteerUserId: string,
    requestData: CreateCoverageRequest,
  ): Promise<string>;
  cancelCoverageRequest(
    requestingVolunteerUserId: string,
    coverageRequestId: string,
  ): Promise<void>;
  fulfillCoverageRequest(
    coveredByVolunteerUserId: string,
    coverageRequestId: string,
  ): Promise<void>;
  unassignCoverage(
    coveredByVolunteerUserId: string,
    coverageRequestId: string,
  ): Promise<void>;
}

export class CoverageService implements ICoverageService {
  private readonly db: Drizzle;
  private readonly currentSessionService: ICurrentSessionService;
  private readonly volunteerService: IVolunteerService;
  private readonly shiftService: IShiftService;
  private readonly notificationEventService: INotificationEventService;

  constructor({
    db,
    currentSessionService,
    volunteerService,
    shiftService,
    notificationEventService,
  }: {
    db: Drizzle;
    currentSessionService: ICurrentSessionService;
    volunteerService: IVolunteerService;
    shiftService: IShiftService;
    notificationEventService: INotificationEventService;
  }) {
    this.db = db;
    this.currentSessionService = currentSessionService;
    this.volunteerService = volunteerService;
    this.shiftService = shiftService;
    this.notificationEventService = notificationEventService;
  }

  async getCoverageRequestsForShift(
    shiftId: string,
  ): Promise<CoverageRequest[]> {
    const coverageRequestDBs = await this.db
      .select()
      .from(coverageRequest)
      .where(eq(coverageRequest.shiftId, shiftId));

    return this.loadCoverageRequestModels(coverageRequestDBs);
  }

  async listCoverageRequests(
    input: ListCoverageRequestsInput,
  ): Promise<
    ListResponse<ListCoverageRequestBase | ListCoverageRequestWithReason>
  > {
    const currentUser = this.currentSessionService.requireUser();
    const viewerUserId = currentUser.id;
    const viewerRole = currentUser.role;
    const { perPage, offset } = getPagination(input);
    const {
      status,
      from,
      to,
      upcomingOnly,
      publishedOnly,
      courseIds,
      sortOrder,
    } = input;

    const requesterCheckedIn = exists(
      requesterAttendanceQuery(
        this.db,
        shift.id,
        coverageRequest.requestingVolunteerUserId,
      ),
    );
    const unavailable = or(eq(shift.canceled, true), requesterCheckedIn)!;

    // Build WHERE conditions
    const whereConditions: SQL<unknown>[] = [];

    // Optional status filter
    if (status) {
      whereConditions.push(eq(coverageRequest.status, status));
      if (status === CoverageStatus.open)
        whereConditions.push(not(unavailable));
    }

    // Optional lower bound date filter
    if (from) {
      whereConditions.push(gte(shift.startAt, from));
    }

    if (upcomingOnly) {
      whereConditions.push(gte(shift.startAt, Temporal.Now.instant()));
    }

    // Optional upper bound date filter
    if (to) {
      const before = lte(shift.startAt, to);
      whereConditions.push(
        input.includeUnavailableBeforeStart
          ? or(
              before,
              and(eq(coverageRequest.status, CoverageStatus.open), unavailable),
            )!
          : before,
      );
    }

    // Optional course filter
    if (courseIds?.length) {
      whereConditions.push(inArray(course.id, courseIds));
    }

    // only show coverage for published terms
    if (
      publishedOnly ||
      !hasPermission({
        role: viewerRole,
        permission: { terms: ["view-unpublished"] },
      })
    ) {
      whereConditions.push(eq(term.published, true));
    }

    // Role-based visibility filter for those who can't view all:
    // - See open requests EXCEPT for shifts they're already assigned to
    // - Always see their own requests (as requester or covering volunteer)
    if (
      !hasPermission({
        role: viewerRole,
        permission: { shifts: ["view-all"] },
      })
    ) {
      const cr2 = aliasedTable(coverageRequest, "cr2");
      whereConditions.push(
        or(
          // Show open requests only if volunteer is NOT already assigned to the shift
          and(
            eq(coverageRequest.status, CoverageStatus.open),
            not(unavailable),
            // Not assigned via schedule
            notExists(
              this.db
                .select({ one: sql`1` })
                .from(volunteerToSchedule)
                .where(
                  and(
                    eq(volunteerToSchedule.scheduleId, shift.scheduleId),
                    eq(volunteerToSchedule.volunteerUserId, viewerUserId),
                  ),
                ),
            ),
            // Not already covering this shift via another resolved coverage request
            notExists(
              this.db
                .select({ one: sql`1` })
                .from(cr2)
                .where(
                  and(
                    eq(cr2.shiftId, shift.id),
                    eq(cr2.coveredByVolunteerUserId, viewerUserId),
                    eq(cr2.status, CoverageStatus.resolved),
                  ),
                ),
            ),
          ),
          // Always show their own requests (as requester)
          eq(coverageRequest.requestingVolunteerUserId, viewerUserId),
          // Always show requests they're covering
          eq(coverageRequest.coveredByVolunteerUserId, viewerUserId),
        )!,
      );
    }

    // Query with pagination and total count
    const rows = await this.db
      .select({
        totalRecords: sql<number>`count(*) over()`.mapWith(Number),
        coverageRequest: coverageRequest,
        requesterCheckedIn: requesterCheckedIn.mapWith(Boolean),
        shift: {
          id: shift.id,
          canceled: shift.canceled,
          date: shift.date,
          startAt: shift.startAt,
          endAt: shift.endAt,
          scheduleId: shift.scheduleId,
        },
        course: {
          id: course.id,
          name: course.name,
          termId: course.termId,
          image: course.image,
          description: course.description,
          locationType: course.locationType,
          location: course.location,
          category: course.category,
          subcategory: course.subcategory,
        },
      })
      .from(coverageRequest)
      .innerJoin(shift, eq(coverageRequest.shiftId, shift.id))
      .innerJoin(course, eq(shift.courseId, course.id))
      .innerJoin(term, eq(course.termId, term.id))
      .where(whereConditions.length > 0 ? and(...whereConditions) : undefined)
      .orderBy(
        sortOrder === "asc" ? asc(shift.startAt) : desc(shift.startAt),
        desc(coverageRequest.id),
      )
      .limit(perPage)
      .offset(offset);

    if (rows.length === 0) {
      return { data: [], total: 0, nextCursor: null };
    }

    // Batch load instructors by schedule
    const scheduleIds = [...new Set(rows.map((r) => r.shift.scheduleId))];
    const instructorRecords = await this.db
      .select({
        scheduleId: instructorToSchedule.scheduleId,
        instructor: getViewSelectedFields(instructorUserView),
      })
      .from(instructorToSchedule)
      .innerJoin(
        instructorUserView,
        eq(instructorToSchedule.instructorUserId, instructorUserView.id),
      )
      .where(inArray(instructorToSchedule.scheduleId, scheduleIds));

    const instructorsBySchedule = new Map<
      string,
      ReturnType<typeof buildUser>[]
    >();
    for (const record of instructorRecords) {
      const list = instructorsBySchedule.get(record.scheduleId) ?? [];
      list.push(buildUser(record.instructor));
      instructorsBySchedule.set(record.scheduleId, list);
    }

    // Batch load shifts to get volunteers
    const shiftIds = [...new Set(rows.map((r) => r.shift.id))];
    const shiftModels = await this.shiftService.getShiftsByIds(shiftIds);
    const volunteersByShift = new Map(
      shiftModels.map((s) => [
        s.id,
        s.volunteers.map((v) => getEmbeddedVolunteer(v)),
      ]),
    );

    // Extract volunteer IDs for batch loading
    const volunteerIds = uniqueDefined(
      rows
        .flatMap((row) => [
          row.coverageRequest.requestingVolunteerUserId,
          row.coverageRequest.coveredByVolunteerUserId,
        ])
        .filter((id): id is string => id !== null),
    );

    // Batch load volunteers
    const volunteers = toMap(
      await this.volunteerService.getVolunteers(volunteerIds),
    );

    // Calculate pagination
    const total = rows[0]?.totalRecords ?? 0;
    const loadedSoFar = offset + rows.length;
    const nextCursor = loadedSoFar < total ? loadedSoFar : null;

    // Map to response type based on role
    const data = rows.map((row) => {
      const requestingVolunteer = volunteers.get(
        row.coverageRequest.requestingVolunteerUserId,
      )!;
      const coveringVolunteer = row.coverageRequest.coveredByVolunteerUserId
        ? volunteers.get(row.coverageRequest.coveredByVolunteerUserId)
        : undefined;

      const embeddedShift: EmbeddedShift = {
        id: row.shift.id,
        canceled: row.shift.canceled,
        date: row.shift.date,
        startAt: row.shift.startAt,
        endAt: row.shift.endAt,
        class: {
          id: row.course.id,
          name: row.course.name,
          termId: row.course.termId,
          image: row.course.image,
          description: row.course.description,
          locationType: row.course.locationType,
          location: row.course.location,
          category: row.course.category,
          subcategory: row.course.subcategory,
        },
        instructors: instructorsBySchedule.get(row.shift.scheduleId) ?? [],
        volunteers: volunteersByShift.get(row.shift.id) ?? [],
      };

      const coverageModel = buildCoverageRequest(
        row.coverageRequest,
        embeddedShift,
        requestingVolunteer,
        coveringVolunteer,
        row.requesterCheckedIn,
      );

      // Return admin view with reason fields, or base view for volunteers
      if (
        hasPermission({
          role: viewerRole,
          permission: { shifts: ["view-all"] },
        })
      ) {
        return getListCoverageRequestWithReason(coverageModel);
      }
      return getListCoverageRequestBase(coverageModel);
    });

    return { data, total, nextCursor };
  }

  async getCoverageRequestById(
    id: string,
  ): Promise<ListCoverageRequestBase | ListCoverageRequestWithReason> {
    const currentUser = this.currentSessionService.requireUser();
    const viewerRole = currentUser.role;

    const request = await this.getCoverageRequestByIds([id]).then(
      (req) => req[0]!,
    );

    const canViewAll = hasPermission({
      role: viewerRole,
      permission: { shifts: ["view-all"] },
    });

    if (!canViewAll) {
      const isRequester = request.requestingVolunteer.id === currentUser.id;
      const isCovering = request.coveringVolunteer?.id === currentUser.id;
      const isOpen =
        request.status === CoverageStatus.open &&
        !request.shift.canceled &&
        !request.requesterCheckedIn;

      if (!isRequester && !isCovering && !isOpen) {
        throw new NeuronError(
          "Unable to find coverage request",
          NeuronErrorCodes.BAD_REQUEST,
        );
      }
    }

    if (canViewAll) {
      return getListCoverageRequestWithReason(request);
    }
    return getListCoverageRequestBase(request);
  }

  async getCoverageRequestByIds(ids: string[]): Promise<CoverageRequest[]> {
    if (ids.length === 0) return [];

    const coverageRequestDBs = await this.db
      .select()
      .from(coverageRequest)
      .where(inArray(coverageRequest.id, ids));

    if (coverageRequestDBs.length !== ids.length) {
      throw new NeuronError(
        "Unable to find coverage request",
        NeuronErrorCodes.BAD_REQUEST,
      );
    }

    return this.loadCoverageRequestModels(coverageRequestDBs);
  }

  async createCoverageRequest(
    requestingVolunteerUserId: string,
    requestData: CreateCoverageRequest,
  ): Promise<string> {
    return this.db.transaction(async (tx) => {
      await this.shiftService.assertValidShift(
        requestingVolunteerUserId,
        requestData.shiftId,
        tx,
      );

      const [created] = await tx
        .insert(coverageRequest)
        .values({
          shiftId: requestData.shiftId,
          category: requestData.category,
          details: requestData.details,
          comments: requestData.comments,
          requestingVolunteerUserId: requestingVolunteerUserId,
        })
        .onConflictDoNothing()
        .returning({
          id: coverageRequest.id,
          version: coverageRequest.version,
        });

      if (!created) {
        throw new NeuronError(
          "You already have a coverage request for this shift.",
          NeuronErrorCodes.BAD_REQUEST,
        );
      }
      const coverageRequestId = created.id;

      // Fetch shift + course info for notification
      const [shiftInfo] = await tx
        .select({
          courseId: shift.courseId,
          startAt: shift.startAt,
          endAt: shift.endAt,
          courseName: course.name,
        })
        .from(shift)
        .innerJoin(course, eq(course.id, shift.courseId))
        .where(eq(shift.id, requestData.shiftId))
        .limit(1);

      if (shiftInfo) {
        const currentUser = this.currentSessionService.getUser();
        await this.notificationEventService.notifyCoverageRequested(
          {
            coverageRequestId,
            coverageRequestVersion: created.version,
            shiftId: requestData.shiftId,
            classId: shiftInfo.courseId,
            className: shiftInfo.courseName,
            shiftDate: formatDate(shiftInfo.startAt),
            shiftStartAt: shiftInfo.startAt,
            shiftEndAt: shiftInfo.endAt,
            requestingVolunteerUserId,
            requestingVolunteerName: currentUser
              ? `${currentUser.name} ${currentUser.lastName}`
              : "A volunteer",
            reason: requestData.details,
          },
          tx,
        );
      }

      return coverageRequestId;
    });
  }

  async cancelCoverageRequest(
    requestingVolunteerUserId: string,
    coverageRequestId: string,
  ): Promise<void> {
    await this.db.transaction(async (tx) => {
      const shiftRow = await this.lockCoverageShift(tx, coverageRequestId);
      const [request] = await tx
        .select({
          id: coverageRequest.id,
          status: coverageRequest.status,
        })
        .from(coverageRequest)
        .where(
          and(
            eq(coverageRequest.id, coverageRequestId),
            eq(
              coverageRequest.requestingVolunteerUserId,
              requestingVolunteerUserId,
            ),
          ),
        )
        .for("update");

      if (!request) {
        throw new NeuronError(
          `Could not find coverage request with id ${coverageRequestId} requested by volunteer with id ${requestingVolunteerUserId}.`,
          NeuronErrorCodes.NOT_FOUND,
        );
      }

      if (shiftRow?.canceled) {
        throw new NeuronError(
          "Cannot withdraw a request for a cancelled shift.",
          NeuronErrorCodes.BAD_REQUEST,
        );
      }

      const [attendance] = shiftRow
        ? await requesterAttendanceQuery(
            tx,
            shiftRow.id,
            requestingVolunteerUserId,
          ).limit(1)
        : [];
      if (attendance)
        throw new NeuronError(
          "The requester has already checked in.",
          NeuronErrorCodes.BAD_REQUEST,
        );

      if (request.status != CoverageStatus.open) {
        throw new NeuronError(
          "Coverage request is not open.",
          NeuronErrorCodes.BAD_REQUEST,
        );
      }

      if (
        !shiftRow ||
        Temporal.Instant.compare(shiftRow.startAt, Temporal.Now.instant()) <= 0
      ) {
        throw new NeuronError(
          "Can not cancel a coverage request for a past shift.",
          NeuronErrorCodes.BAD_REQUEST,
        );
      }

      const affected = await tx
        .update(coverageRequest)
        .set({
          status: CoverageStatus.withdrawn,
          version: sql`${coverageRequest.version} + 1`,
        })
        .where(eq(coverageRequest.id, coverageRequestId))
        .returning();

      if (affected.length < 1) {
        throw new NeuronError(
          "Failed to cancel coverage request",
          NeuronErrorCodes.BAD_REQUEST,
        );
      }
    });
  }

  async fulfillCoverageRequest(
    coveredByVolunteerUserId: string,
    coverageRequestId: string,
  ): Promise<void> {
    await this.db.transaction(async (tx) => {
      const shiftRow = await this.lockCoverageShift(tx, coverageRequestId);
      const currentUser = this.currentSessionService.getUser();
      const canViewUnpublished =
        currentUser &&
        hasPermission({
          user: currentUser,
          permission: { terms: ["view-unpublished"] },
        });
      if (!shiftRow || (!shiftRow.published && !canViewUnpublished)) {
        throw new NeuronError(
          `Could not find shift for coverage request ${coverageRequestId}.`,
          NeuronErrorCodes.NOT_FOUND,
        );
      }

      const [request] = await tx
        .select({
          id: coverageRequest.id,
          status: coverageRequest.status,
          requestingVolunteerUserId: coverageRequest.requestingVolunteerUserId,
        })
        .from(coverageRequest)
        .where(eq(coverageRequest.id, coverageRequestId))
        .for("update");

      if (!request) {
        throw new NeuronError(
          `Could not find coverage request with id ${coverageRequestId}.`,
          NeuronErrorCodes.NOT_FOUND,
        );
      }

      if (request.status != CoverageStatus.open) {
        throw new NeuronError(
          "Coverage request is not open.",
          NeuronErrorCodes.BAD_REQUEST,
        );
      }

      if (shiftRow.canceled) {
        throw new NeuronError(
          "Cannot fulfill a coverage request for a canceled shift.",
          NeuronErrorCodes.BAD_REQUEST,
        );
      }

      if (
        Temporal.Instant.compare(shiftRow.startAt, Temporal.Now.instant()) <= 0
      ) {
        throw new NeuronError(
          "Can not fulfill a coverage request for a past shift.",
          NeuronErrorCodes.BAD_REQUEST,
        );
      }

      const [checkedIn] = await requesterAttendanceQuery(
        tx,
        shiftRow.id,
        request.requestingVolunteerUserId,
      ).limit(1);
      if (checkedIn)
        throw new NeuronError(
          "The requester has already checked in.",
          NeuronErrorCodes.BAD_REQUEST,
        );
      const roster = await getEffectiveShiftVolunteers(
        tx,
        shiftRow.scheduleId,
        shiftRow.id,
        { activeOnly: false },
      );
      if (roster.some(({ userId }) => userId === coveredByVolunteerUserId)) {
        throw new NeuronError(
          "Cannot cover a shift you are already assigned to.",
          NeuronErrorCodes.BAD_REQUEST,
        );
      }

      const affected = await tx
        .update(coverageRequest)
        .set({
          status: CoverageStatus.resolved,
          coveredByVolunteerUserId: coveredByVolunteerUserId,
          version: sql`${coverageRequest.version} + 1`,
        })
        .where(eq(coverageRequest.id, coverageRequestId))
        .returning({ version: coverageRequest.version });

      if (affected.length < 1) {
        throw new NeuronError(
          "Failed to fill coverage request",
          NeuronErrorCodes.BAD_REQUEST,
        );
      }

      // Notify admins, instructors, and requesting volunteer atomically
      const [requestingUser] = await tx
        .select({ name: user.name, lastName: user.lastName })
        .from(user)
        .where(eq(user.id, request.requestingVolunteerUserId))
        .limit(1);

      await this.notificationEventService.notifyCoverageFilled(
        {
          coverageRequestId,
          coverageRequestVersion: affected[0]!.version,
          shiftId: shiftRow.id,
          classId: shiftRow.courseId,
          className: shiftRow.courseName,
          shiftDate: formatDate(shiftRow.startAt),
          coveredByVolunteerUserId,
          coveredByVolunteerName: currentUser
            ? `${currentUser.name} ${currentUser.lastName}`
            : "A volunteer",
          requestingVolunteerUserId: request.requestingVolunteerUserId,
          requestingVolunteerName: requestingUser
            ? `${requestingUser.name} ${requestingUser.lastName}`
            : "A volunteer",
        },
        tx,
      );
    });
  }

  async unassignCoverage(
    coveredByVolunteerUserId: string,
    coverageRequestId: string,
  ): Promise<void> {
    await this.db.transaction(async (tx) => {
      const shiftRow = await this.lockCoverageShift(tx, coverageRequestId);
      const [request] = await tx
        .select({
          id: coverageRequest.id,
        })
        .from(coverageRequest)
        .where(
          and(
            eq(coverageRequest.id, coverageRequestId),
            eq(
              coverageRequest.coveredByVolunteerUserId,
              coveredByVolunteerUserId,
            ),
          ),
        )
        .for("update");

      if (!request) {
        throw new NeuronError(
          `Could not find coverage request with id ${coverageRequestId} covered by volunteer with id ${coveredByVolunteerUserId}.`,
          NeuronErrorCodes.NOT_FOUND,
        );
      }

      if (
        !shiftRow ||
        Temporal.Instant.compare(shiftRow.startAt, Temporal.Now.instant()) <= 0
      ) {
        throw new NeuronError(
          "Can not unassign coverage to a coverage request for a past shift.",
          NeuronErrorCodes.BAD_REQUEST,
        );
      }

      if (shiftRow.canceled) {
        throw new NeuronError(
          "Cannot reopen a coverage request for a canceled shift.",
          NeuronErrorCodes.BAD_REQUEST,
        );
      }

      const affected = await tx
        .update(coverageRequest)
        .set({
          status: CoverageStatus.open,
          requestingVolunteerUserId: coveredByVolunteerUserId,
          coveredByVolunteerUserId: null,
          version: sql`${coverageRequest.version} + 1`,
        })
        .where(eq(coverageRequest.id, coverageRequestId))
        .returning({ version: coverageRequest.version })
        .catch((error: unknown) => {
          if (!isUniqueViolation(error)) throw error;
          throw new NeuronError(
            "You already have a coverage request for this shift.",
            NeuronErrorCodes.BAD_REQUEST,
          );
        });

      if (affected.length < 1) {
        throw new NeuronError(
          "Failed to unassign coverage.",
          NeuronErrorCodes.BAD_REQUEST,
        );
      }

      await this.notificationEventService.notifyCoverageAvailable(
        {
          coverageRequestId,
          coverageRequestVersion: affected[0]!.version,
          shiftId: shiftRow.id,
          classId: shiftRow.courseId,
          className: shiftRow.courseName,
          shiftDate: formatDate(shiftRow.startAt),
          shiftStartAt: shiftRow.startAt,
          shiftEndAt: shiftRow.endAt,
          requestingVolunteerUserId: coveredByVolunteerUserId,
        },
        tx,
      );
    });
  }

  // Always lock the shift before its coverage request. Shift deletion takes
  // the same order when the foreign key cascades.
  private async lockCoverageShift(tx: Transaction, coverageRequestId: string) {
    const [shiftRow] = await tx
      .select({
        id: shift.id,
        scheduleId: shift.scheduleId,
        startAt: shift.startAt,
        endAt: shift.endAt,
        canceled: shift.canceled,
        courseId: shift.courseId,
        courseName: course.name,
        published: term.published,
      })
      .from(shift)
      .innerJoin(coverageRequest, eq(coverageRequest.shiftId, shift.id))
      .innerJoin(course, eq(course.id, shift.courseId))
      .innerJoin(term, eq(term.id, course.termId))
      .where(eq(coverageRequest.id, coverageRequestId))
      .for("update", { of: shift });

    return shiftRow;
  }

  private async loadCoverageRequestModels(
    requestDBs: CoverageRequestDB[],
  ): Promise<CoverageRequest[]> {
    if (requestDBs.length === 0) return [];

    // Batch load shifts (includes class, instructors, volunteers)
    const shiftIds = uniqueDefined(requestDBs.map((r) => r.shiftId));
    const shiftModels = await this.shiftService.getShiftsByIds(shiftIds);

    // Build shift map with embedded shift data
    const shiftMap = new Map<string, EmbeddedShift>(
      shiftModels.map((s) => [
        s.id,
        {
          id: s.id,
          date: s.date,
          startAt: s.startAt,
          endAt: s.endAt,
          canceled: s.canceled,
          class: s.class,
          instructors: s.instructors,
          volunteers: s.volunteers.map((v) => getEmbeddedVolunteer(v)),
        },
      ]),
    );

    // Batch load volunteers for coverage requests
    const volunteerIds = uniqueDefined(
      requestDBs
        .flatMap((request) => [
          request.coveredByVolunteerUserId,
          request.requestingVolunteerUserId,
        ])
        .filter((r) => r !== null),
    );
    const volunteers = toMap(
      await this.volunteerService.getVolunteers(volunteerIds),
    );

    const checkedInByRequest = new Map(
      shiftModels.flatMap((s) =>
        s.coverageRequests.map(
          (r) => [r.id, r.requesterCheckedIn ?? false] as const,
        ),
      ),
    );
    return requestDBs.map((req) =>
      buildCoverageRequest(
        req,
        shiftMap.get(req.shiftId)!,
        volunteers.get(req.requestingVolunteerUserId)!,
        req.coveredByVolunteerUserId
          ? volunteers.get(req.coveredByVolunteerUserId)!
          : undefined,
        checkedInByRequest.get(req.id) ?? false,
      ),
    );
  }
}
