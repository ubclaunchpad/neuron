import {
  CoverageInvolvement,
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
import {
  user,
  volunteer,
  volunteerAvailability,
  coursePreference,
} from "@/server/db/schema/user";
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
  ne,
  gte,
  inArray,
  isNotNull,
  lte,
  notExists,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import type { IVolunteerService } from "./volunteerService";
import type { IShiftService } from "./shiftService";
import {
  canViewShiftRoster,
  getEffectiveShiftVolunteers,
  publishedVisibilityConditions,
} from "./shiftQueries";
import type { ICurrentSessionService } from "../currentSessionService";
import type { INotificationEventService } from "../notificationEventService";

import {
  escapeLikePattern,
  hasVolunteerScheduleConflict,
  requesterAttendanceQuery,
  volunteerScheduleConflictExists,
} from "./coverageQueries";
import { doesShiftMatchAvailability } from "@/utils/availabilityUtils";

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

  private canViewCoverageContact(
    request: Pick<CoverageRequest, "requestingVolunteer" | "coveringVolunteer">,
    viewerId: string,
    canViewRoster: boolean,
  ): boolean {
    return (
      canViewRoster ||
      request.requestingVolunteer.id === viewerId ||
      request.coveringVolunteer?.id === viewerId
    );
  }

  private volunteerNotOnShiftConditions(
    viewerUserId: string,
    crAlias: string,
  ): SQL<unknown>[] {
    const cr = aliasedTable(coverageRequest, crAlias);
    return [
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
      notExists(
        this.db
          .select({ one: sql`1` })
          .from(cr)
          .where(
            and(
              eq(cr.shiftId, shift.id),
              eq(cr.coveredByVolunteerUserId, viewerUserId),
              eq(cr.status, CoverageStatus.resolved),
            ),
          ),
      ),
    ];
  }

  private volunteerMatchesSearch(
    userIdCol:
      | typeof coverageRequest.requestingVolunteerUserId
      | typeof coverageRequest.coveredByVolunteerUserId,
    pattern: string,
    aliasPrefix: string,
    includePreferredName: boolean,
  ): SQL<unknown> {
    const u = aliasedTable(user, `${aliasPrefix}_user`);
    const baseNameConditions = [
      sql`${u.name} ILIKE ${pattern} ESCAPE '\\'`,
      sql`${u.lastName} ILIKE ${pattern} ESCAPE '\\'`,
      sql`(${u.name} || ' ' || ${u.lastName}) ILIKE ${pattern} ESCAPE '\\'`,
    ];

    if (!includePreferredName) {
      return exists(
        this.db
          .select({ one: sql`1` })
          .from(u)
          .where(and(eq(u.id, userIdCol), or(...baseNameConditions))),
      );
    }

    const v = aliasedTable(volunteer, `${aliasPrefix}_vol`);
    return exists(
      this.db
        .select({ one: sql`1` })
        .from(u)
        .leftJoin(v, eq(v.userId, u.id))
        .where(
          and(
            eq(u.id, userIdCol),
            or(
              ...baseNameConditions,
              sql`COALESCE(${v.preferredName}, '') ILIKE ${pattern} ESCAPE '\\'`,
              sql`(COALESCE(${v.preferredName}, '') || ' ' || ${u.lastName}) ILIKE ${pattern} ESCAPE '\\'`,
            ),
          ),
        ),
    );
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
      involvement,
      from,
      to,
      upcomingOnly,
      publishedOnly,
      search,
      courseIds,
      locationTypes,
      classCategories,
      preferredClasses,
      excludeConflicts,
      matchesAvailability = false,
      categories,
      requestingVolunteerIds,
      coveringVolunteerIds,
      sortOrder,
    } = input;

    const canViewAll = hasPermission({
      role: viewerRole,
      permission: { shifts: ["view-all"] },
    });
    const canViewUsers = hasPermission({
      role: viewerRole,
      permission: { users: ["view"] },
    });
    const canPreferClasses = hasPermission({
      role: viewerRole,
      permission: { classes: ["prefer"] },
    });
    const showScheduleFit =
      !canViewAll &&
      hasPermission({
        role: viewerRole,
        permission: { coverage: ["fill"] },
      });

    if (categories?.length && !canViewAll) {
      throw new NeuronError(
        "You do not have permission to filter by coverage reason.",
        NeuronErrorCodes.FORBIDDEN,
      );
    }

    if (
      (requestingVolunteerIds?.length || coveringVolunteerIds?.length) &&
      (!canViewAll || !canViewUsers)
    ) {
      throw new NeuronError(
        "You do not have permission to filter by volunteer.",
        NeuronErrorCodes.FORBIDDEN,
      );
    }

    if (preferredClasses && !canPreferClasses) {
      throw new NeuronError(
        "You do not have permission to filter by preferred classes.",
        NeuronErrorCodes.FORBIDDEN,
      );
    }

    const requesterCheckedIn = exists(
      requesterAttendanceQuery(
        this.db,
        shift.id,
        coverageRequest.requestingVolunteerUserId,
      ),
    );

    // Build WHERE conditions
    const whereConditions: SQL<unknown>[] = [eq(shift.canceled, false)];

    // Optional status filter
    if (status) {
      whereConditions.push(eq(coverageRequest.status, status));
      if (status === CoverageStatus.open)
        whereConditions.push(not(requesterCheckedIn));
    }

    // Optional volunteer involvement scope (always bound to currentUser.id)
    if (involvement === CoverageInvolvement.available) {
      whereConditions.push(
        eq(coverageRequest.status, CoverageStatus.open),
        not(requesterCheckedIn),
        ne(coverageRequest.requestingVolunteerUserId, viewerUserId),
        ...this.volunteerNotOnShiftConditions(viewerUserId, "cr_avail_cover"),
      );
    } else if (involvement === CoverageInvolvement.covering) {
      whereConditions.push(
        eq(coverageRequest.coveredByVolunteerUserId, viewerUserId),
      );
    } else if (involvement === CoverageInvolvement["my-requests"]) {
      whereConditions.push(
        eq(coverageRequest.requestingVolunteerUserId, viewerUserId),
      );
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
              and(
                eq(coverageRequest.status, CoverageStatus.open),
                requesterCheckedIn,
              ),
            )!
          : before,
      );
    }

    // Optional course filter
    if (courseIds?.length) {
      whereConditions.push(inArray(course.id, courseIds));
    }

    // Optional location type filter
    if (locationTypes?.length) {
      whereConditions.push(inArray(course.locationType, locationTypes));
    }

    // Optional class category filter
    if (classCategories?.length) {
      whereConditions.push(inArray(course.category, classCategories));
    }

    // Optional volunteer preferred classes filter
    if (preferredClasses) {
      const isPreferred = exists(
        this.db
          .select({ one: sql`1` })
          .from(coursePreference)
          .where(
            and(
              eq(coursePreference.volunteerUserId, viewerUserId),
              eq(coursePreference.courseId, course.id),
            ),
          ),
      );
      whereConditions.push(
        preferredClasses === "only" ? isPreferred : not(isPreferred),
      );
    }

    // Optional volunteer schedule-fit filters
    if (excludeConflicts && showScheduleFit) {
      whereConditions.push(
        not(
          volunteerScheduleConflictExists(this.db, {
            volunteerUserId: viewerUserId,
            excludeShiftId: shift.id,
            shiftStartAt: shift.startAt,
            shiftEndAt: shift.endAt,
          }),
        ),
      );
    }

    if (matchesAvailability && showScheduleFit) {
      whereConditions.push(isNotNull(volunteerAvailability.slots));
    }

    // Admin-only filters (already permission-checked above)
    if (categories?.length) {
      whereConditions.push(inArray(coverageRequest.category, categories));
    }

    if (requestingVolunteerIds?.length) {
      whereConditions.push(
        inArray(
          coverageRequest.requestingVolunteerUserId,
          requestingVolunteerIds,
        ),
      );
    }

    if (coveringVolunteerIds?.length) {
      whereConditions.push(
        inArray(coverageRequest.coveredByVolunteerUserId, coveringVolunteerIds),
      );
    }

    // Optional search query (never search private reason fields for non-admins)
    const trimmedSearch = search?.trim();
    if (trimmedSearch) {
      const pattern = `%${escapeLikePattern(trimmedSearch)}%`;
      const instUser = aliasedTable(user, "search_inst_user");
      const instSched = aliasedTable(instructorToSchedule, "search_inst_sched");

      const searchConditions: SQL<unknown>[] = [
        sql`${course.name} ILIKE ${pattern} ESCAPE '\\'`,
        sql`${course.category} ILIKE ${pattern} ESCAPE '\\'`,
        sql`COALESCE(${course.location}, '') ILIKE ${pattern} ESCAPE '\\'`,
        this.volunteerMatchesSearch(
          coverageRequest.requestingVolunteerUserId,
          pattern,
          "search_req",
          canViewUsers,
        ),
        this.volunteerMatchesSearch(
          coverageRequest.coveredByVolunteerUserId,
          pattern,
          "search_cov",
          canViewUsers,
        ),
        exists(
          this.db
            .select({ one: sql`1` })
            .from(instSched)
            .innerJoin(instUser, eq(instUser.id, instSched.instructorUserId))
            .where(
              and(
                eq(instSched.scheduleId, shift.scheduleId),
                or(
                  sql`${instUser.name} ILIKE ${pattern} ESCAPE '\\'`,
                  sql`${instUser.lastName} ILIKE ${pattern} ESCAPE '\\'`,
                  sql`(${instUser.name} || ' ' || ${instUser.lastName}) ILIKE ${pattern} ESCAPE '\\'`,
                ),
              ),
            ),
        ),
      ];

      if (canViewAll) {
        searchConditions.push(
          sql`${coverageRequest.details} ILIKE ${pattern} ESCAPE '\\'`,
          sql`COALESCE(${coverageRequest.comments}, '') ILIKE ${pattern} ESCAPE '\\'`,
        );
      }

      whereConditions.push(or(...searchConditions)!);
    }

    // only show coverage for published terms and published classes
    whereConditions.push(
      ...publishedVisibilityConditions(currentUser, { publishedOnly }),
    );

    // Role-based visibility filter for those who can't view all:
    // - See open requests EXCEPT for shifts they're already assigned to
    // - Always see their own requests (as requester or covering volunteer)
    if (!canViewAll) {
      whereConditions.push(
        or(
          // Show open requests only if volunteer is NOT already assigned to the shift
          and(
            eq(coverageRequest.status, CoverageStatus.open),
            not(requesterCheckedIn),
            ...this.volunteerNotOnShiftConditions(viewerUserId, "cr2"),
          ),
          // Always show their own requests (as requester)
          eq(coverageRequest.requestingVolunteerUserId, viewerUserId),
          // Always show requests they're covering
          eq(coverageRequest.coveredByVolunteerUserId, viewerUserId),
        )!,
      );
    }

    // Query with pagination and total count
    const query = this.db
      .select({
        totalRecords: sql<number>`count(*) over()`.mapWith(Number),
        coverageRequest,
        termId: course.termId,
        startAt: shift.startAt,
        endAt: shift.endAt,
        availability: volunteerAvailability.slots,
      })
      .from(coverageRequest)
      .innerJoin(shift, eq(coverageRequest.shiftId, shift.id))
      .innerJoin(course, eq(shift.courseId, course.id))
      .innerJoin(term, eq(course.termId, term.id))
      // At most one answer per viewer and term, so the join preserves pagination.
      .leftJoin(
        volunteerAvailability,
        showScheduleFit
          ? and(
              eq(volunteerAvailability.volunteerUserId, viewerUserId),
              eq(volunteerAvailability.termId, course.termId),
            )
          : sql`false`,
      )
      .where(whereConditions.length > 0 ? and(...whereConditions) : undefined)
      .orderBy(
        sortOrder === "asc" ? asc(shift.startAt) : desc(shift.startAt),
        desc(coverageRequest.id),
      )
      .$dynamic();

    // Match availability in Node, like the result's own flag. Postgres ships
    // separate time zone rules, which can put a shift in another local hour.
    const matches =
      matchesAvailability && showScheduleFit
        ? (await query).filter(({ availability, startAt, endAt }) =>
            doesShiftMatchAvailability(
              availability ?? undefined,
              startAt,
              endAt,
            ),
          )
        : undefined;
    const rows = matches
      ? matches.slice(offset, offset + perPage)
      : await query.limit(perPage).offset(offset);

    if (rows.length === 0) {
      return { data: [], total: matches?.length ?? 0, nextCursor: null };
    }

    const entries = await this.loadCoverageRequestEntries(
      rows.map((row) => row.coverageRequest),
    );
    const isOpenCoverCandidate = (request: CoverageRequest) =>
      request.status === CoverageStatus.open &&
      !request.shift.canceled &&
      !request.requesterCheckedIn &&
      request.requestingVolunteer.id !== viewerUserId;

    // Compute schedule conflicts post-LIMIT for just the returned open candidate
    // shifts so closed/past/own rows and pre-LIMIT window scans avoid extra SQL work.
    const conflictingShiftIds = new Set<string>();
    if (showScheduleFit && !excludeConflicts) {
      const candidateShiftIds = uniqueDefined(
        entries
          .filter(({ request }) => isOpenCoverCandidate(request))
          .map(({ request }) => request.shift.id),
      );
      if (candidateShiftIds.length > 0) {
        const conflictingRows = await this.db
          .select({ shiftId: shift.id })
          .from(shift)
          .where(
            and(
              inArray(shift.id, candidateShiftIds),
              volunteerScheduleConflictExists(this.db, {
                volunteerUserId: viewerUserId,
                excludeShiftId: shift.id,
                shiftStartAt: shift.startAt,
                shiftEndAt: shift.endAt,
              }),
            ),
          );
        for (const r of conflictingRows) {
          conflictingShiftIds.add(r.shiftId);
        }
      }
    }

    // Calculate pagination
    const total = matches?.length ?? rows[0]?.totalRecords ?? 0;
    const loadedSoFar = offset + rows.length;
    const nextCursor = loadedSoFar < total ? loadedSoFar : null;

    const availabilityByTerm = new Map(
      rows.map(({ termId, availability }) => [termId, availability]),
    );
    const data = entries.map(({ request, canViewRoster }) => {
      if (canViewAll) return getListCoverageRequestWithReason(request);
      const includeContact = this.canViewCoverageContact(
        request,
        viewerUserId,
        canViewRoster,
      );
      if (!showScheduleFit)
        return getListCoverageRequestBase(request, { includeContact });

      const candidate = isOpenCoverCandidate(request);
      const availability = availabilityByTerm.get(request.shift.class.termId);
      return getListCoverageRequestBase(
        {
          ...request,
          hasScheduleConflict:
            candidate && conflictingShiftIds.has(request.shift.id),
          matchesAvailability:
            availability != null
              ? candidate &&
                (matchesAvailability ||
                  doesShiftMatchAvailability(
                    availability,
                    request.shift.startAt,
                    request.shift.endAt,
                  ))
              : null,
        },
        { includeContact },
      );
    });

    return { data, total, nextCursor };
  }

  async getCoverageRequestById(
    id: string,
  ): Promise<ListCoverageRequestBase | ListCoverageRequestWithReason> {
    const currentUser = this.currentSessionService.requireUser();
    const viewerRole = currentUser.role;

    const [loaded] = await this.loadCoverageRequestEntriesByIds([id]);
    const { request, canViewRoster } = loaded!;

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

    const includeContact = this.canViewCoverageContact(
      request,
      currentUser.id,
      canViewRoster,
    );
    const canFillCoverage = hasPermission({
      role: viewerRole,
      permission: { coverage: ["fill"] },
    });

    if (canFillCoverage) {
      const [hasConflict, availability] = await Promise.all([
        hasVolunteerScheduleConflict(this.db, {
          volunteerUserId: currentUser.id,
          excludeShiftId: request.shift.id,
          shiftStartAt: request.shift.startAt,
          shiftEndAt: request.shift.endAt,
        }),
        this.db.query.volunteerAvailability.findFirst({
          columns: { slots: true },
          where: and(
            eq(volunteerAvailability.volunteerUserId, currentUser.id),
            eq(volunteerAvailability.termId, request.shift.class.termId),
          ),
        }),
      ]);

      return getListCoverageRequestBase(
        {
          ...request,
          hasScheduleConflict: hasConflict,
          matchesAvailability: availability
            ? doesShiftMatchAvailability(
                availability.slots,
                request.shift.startAt,
                request.shift.endAt,
              )
            : null,
        },
        { includeContact },
      );
    }

    return getListCoverageRequestBase(request, { includeContact });
  }

  async getCoverageRequestByIds(ids: string[]): Promise<CoverageRequest[]> {
    const entries = await this.loadCoverageRequestEntriesByIds(ids);
    return entries.map(({ request }) => request);
  }

  private async loadCoverageRequestEntriesByIds(
    ids: string[],
  ): Promise<{ request: CoverageRequest; canViewRoster: boolean }[]> {
    if (ids.length === 0) return [];

    const coverageRequestDBs = await this.db
      .select()
      .from(coverageRequest)
      .where(inArray(coverageRequest.id, ids));

    const entries = await this.loadCoverageRequestEntries(coverageRequestDBs);
    if (entries.length !== ids.length) {
      throw new NeuronError(
        "Unable to find coverage request",
        NeuronErrorCodes.BAD_REQUEST,
      );
    }

    return entries;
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
      if (!shiftRow) {
        throw new NeuronError(
          `Could not find coverage request with id ${coverageRequestId} requested by volunteer with id ${requestingVolunteerUserId}.`,
          NeuronErrorCodes.NOT_FOUND,
        );
      }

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

      if (shiftRow.canceled) {
        throw new NeuronError(
          "Cannot withdraw a request for a cancelled shift.",
          NeuronErrorCodes.BAD_REQUEST,
        );
      }

      const [attendance] = await requesterAttendanceQuery(
        tx,
        shiftRow.id,
        requestingVolunteerUserId,
      ).limit(1);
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
      if (!shiftRow) {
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

      // Lock the covering volunteer row with FOR NO KEY UPDATE after shift +
      // coverageRequest to serialize concurrent overlapping cover attempts by
      // the same volunteer without conflicting with FK KEY SHARE locks taken
      // by class/schedule edits (e.g. volunteer_to_schedule inserts).
      await tx
        .select({ userId: volunteer.userId })
        .from(volunteer)
        .where(eq(volunteer.userId, coveredByVolunteerUserId))
        .for("no key update");

      const hasOverlap = await hasVolunteerScheduleConflict(tx, {
        volunteerUserId: coveredByVolunteerUserId,
        excludeShiftId: shiftRow.id,
        shiftStartAt: shiftRow.startAt,
        shiftEndAt: shiftRow.endAt,
      });
      if (hasOverlap) {
        throw new NeuronError(
          "This shift overlaps with another shift on your schedule.",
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
      if (!shiftRow) {
        throw new NeuronError(
          `Could not find coverage request with id ${coverageRequestId} covered by volunteer with id ${coveredByVolunteerUserId}.`,
          NeuronErrorCodes.NOT_FOUND,
        );
      }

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
      })
      .from(shift)
      .innerJoin(coverageRequest, eq(coverageRequest.shiftId, shift.id))
      .innerJoin(course, eq(course.id, shift.courseId))
      .innerJoin(term, eq(term.id, course.termId))
      .where(
        and(
          eq(coverageRequest.id, coverageRequestId),
          ...publishedVisibilityConditions(
            this.currentSessionService.getUser(),
          ),
        ),
      )
      .for("update", { of: shift });

    return shiftRow;
  }

  private async loadCoverageRequestModels(
    requestDBs: CoverageRequestDB[],
  ): Promise<CoverageRequest[]> {
    const entries = await this.loadCoverageRequestEntries(requestDBs);
    return entries.map(({ request }) => request);
  }

  private async loadCoverageRequestEntries(
    requestDBs: CoverageRequestDB[],
  ): Promise<{ request: CoverageRequest; canViewRoster: boolean }[]> {
    if (requestDBs.length === 0) return [];

    // Batch load shifts (enforces term and class visibility)
    const shiftIds = uniqueDefined(requestDBs.map((r) => r.shiftId));
    const shiftModels = await this.shiftService.getShiftsByIds(shiftIds);
    const viewer = this.currentSessionService.getUser();

    // Build shift map with viewer-aware embedded shift data
    const shiftMap = new Map<
      string,
      { embedded: EmbeddedShift; canViewRoster: boolean }
    >(
      shiftModels.map((s) => {
        const canViewRoster = !!viewer && canViewShiftRoster(s, viewer);
        return [
          s.id,
          {
            canViewRoster,
            embedded: {
              id: s.id,
              date: s.date,
              startAt: s.startAt,
              endAt: s.endAt,
              canceled: s.canceled,
              class: s.class,
              instructors: s.instructors,
              volunteers: canViewRoster
                ? s.volunteers.map((v) => getEmbeddedVolunteer(v))
                : undefined,
            },
          },
        ];
      }),
    );

    const visibleRequests = requestDBs.filter((req) =>
      shiftMap.has(req.shiftId),
    );
    if (visibleRequests.length === 0) return [];

    // Batch load volunteers for visible coverage requests
    const volunteerIds = uniqueDefined(
      visibleRequests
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
    return visibleRequests.map((req) => {
      const shiftEntry = shiftMap.get(req.shiftId)!;
      return {
        canViewRoster: shiftEntry.canViewRoster,
        request: buildCoverageRequest(
          req,
          shiftEntry.embedded,
          volunteers.get(req.requestingVolunteerUserId)!,
          req.coveredByVolunteerUserId
            ? volunteers.get(req.coveredByVolunteerUserId)!
            : undefined,
          checkedInByRequest.get(req.id) ?? false,
        ),
      };
    });
  }
}
