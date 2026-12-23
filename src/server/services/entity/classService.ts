import {
  buildScheduleRuleFromRRule,
  buildRRuleFromScheduleRule,
  expandScheduleOccurrences,
} from "./scheduleRule";
import {
  and,
  asc,
  gt,
  not,
  between,
  or,
  eq,
  exists,
  inArray,
  type SQL,
} from "drizzle-orm";

import { NEURON_TIMEZONE } from "@/lib/constants";
import { hasPermission } from "@/lib/auth/extensions/permissions";
import { Role } from "@/models/interfaces";
import type {
  ClassRequest,
  CreateClassOutput,
  UpdateClassOutput,
} from "@/models/api/class";
import {
  type CreateScheduleInput,
  type UpdateScheduleInput,
} from "@/models/api/schedule";
import { buildClass, type Class, type ClassResponse } from "@/models/class";
import { buildSchedule } from "@/models/schedule";
import { type Drizzle, type Transaction } from "@/server/db";
import {
  blackout,
  shift,
  course,
  term,
  instructorToSchedule,
  schedule,
  user,
  volunteerToSchedule,
} from "@/server/db/schema";
import { NeuronError, NeuronErrorCodes } from "@/server/errors/neuron-error";
import { toMap, uniqueDefined } from "@/utils/arrayUtils";
import type { ICurrentSessionService } from "@/server/services/currentSessionService";
import { DELETE_IMAGE_JOB_NAME } from "@/server/jobs/definitions/delete-image.job";
import {
  NOTIFY_SCHEDULE_ASSIGNMENT_JOB_NAME,
  type ScheduleAssignmentChange,
} from "@/server/jobs/definitions/notify-schedule-assignment.job";
import type { IJobService } from "../jobService";
import type { IShiftService } from "./shiftService";
import type { ITermService } from "./termService";
import type { IUserService } from "./userService";
import type { IVolunteerService } from "./volunteerService";

export interface IClassService {
  getClassesForSelect(): Promise<{ id: string; name: string }[]>;
  getClassesForRequest(
    listRequest: ClassRequest,
  ): Promise<ClassResponse<Class>>;
  getClasses(ids: string[]): Promise<Class[]>;
  getClass(id: string): Promise<Class>;
  createClass(classCreate: CreateClassOutput): Promise<string>;
  updateClass(classUpdate: UpdateClassOutput): Promise<void>;
  deleteClass(classId: string): Promise<void>;
  publishClass(classId: string): Promise<void>;
  publishAllClasses(): Promise<void>;
  retrieveFullClasses(input: {
    where: SQL<unknown>;
    withTotalCount?: boolean;
    limit?: number;
    offset?: number;
  }): Promise<Class[]>;
}

/** Schedules can't be zero-length or run backwards; the form checks this too,
 * but partial updates only reveal the final times after merging here. */
function assertPositiveDuration(durationMinutes: number): number {
  if (durationMinutes <= 0) {
    throw new NeuronError(
      "End time must be after start time.",
      NeuronErrorCodes.BAD_REQUEST,
    );
  }
  // The column is a whole-minute smallint; seconds in API input would
  // otherwise surface as a database error.
  if (!Number.isInteger(durationMinutes)) {
    throw new NeuronError(
      "Start and end times must be whole minutes.",
      NeuronErrorCodes.BAD_REQUEST,
    );
  }
  return durationMinutes;
}

type TermDates = { startDate: string; endDate: string };

/** Unset custom dates follow the term, so the range can only be checked once
 * merged with it; an inverted range would publish no shifts. */
function assertValidDateRange(
  effectiveStart: string | null | undefined,
  effectiveEnd: string | null | undefined,
  termDates: TermDates,
): void {
  const start = Temporal.PlainDate.from(effectiveStart ?? termDates.startDate);
  const end = Temporal.PlainDate.from(effectiveEnd ?? termDates.endDate);
  if (Temporal.PlainDate.compare(start, end) > 0) {
    throw new NeuronError(
      "A schedule's end date can't be before its start date.",
      NeuronErrorCodes.BAD_REQUEST,
    );
  }
}

export class ClassService implements IClassService {
  private readonly db: Drizzle;
  private readonly currentSessionService: ICurrentSessionService;
  private readonly userService: IUserService;
  private readonly volunteerService: IVolunteerService;
  private readonly termService: ITermService;
  private readonly shiftService: IShiftService;
  private readonly jobService: IJobService;

  constructor({
    db,
    currentSessionService,
    userService,
    volunteerService,
    termService,
    shiftService,
    jobService,
  }: {
    db: Drizzle;
    currentSessionService: ICurrentSessionService;
    userService: IUserService;
    volunteerService: IVolunteerService;
    termService: ITermService;
    shiftService: IShiftService;
    jobService: IJobService;
  }) {
    this.db = db;
    this.currentSessionService = currentSessionService;
    this.userService = userService;
    this.volunteerService = volunteerService;
    this.termService = termService;
    this.shiftService = shiftService;
    this.jobService = jobService;
  }

  async getClassesForSelect(): Promise<{ id: string; name: string }[]> {
    let query = this.db
      .select({ id: course.id, name: course.name })
      .from(course)
      .$dynamic();

    if (
      !hasPermission({
        user: this.currentSessionService.getUser(),
        permission: { terms: ["view-unpublished"] },
      })
    ) {
      query = query
        .innerJoin(term, eq(course.termId, term.id))
        .where(eq(term.published, true));
    }

    return query.orderBy(course.name);
  }

  async getClassesForRequest(
    listRequest: ClassRequest,
  ): Promise<ClassResponse<Class>> {
    const termId = listRequest.term;

    // If term is "current", find the current term
    let termData;
    if (termId === "current") {
      termData = await this.termService.getCurrentTerm();

      if (!termData) {
        throw new NeuronError(
          "No current term found",
          NeuronErrorCodes.NOT_FOUND,
        );
      }
    } else {
      termData = await this.termService.getTerm(termId);
    }

    const classes = await this.retrieveFullClasses({
      // Filter by term
      where: eq(course.termId, termData.id),
      withTotalCount: true,
    });

    return {
      classes: classes,
      term: termData,
    };
  }

  async getClasses(ids: string[]): Promise<Class[]> {
    if (ids.length === 0) return [];

    const classes = await this.retrieveFullClasses({
      where: inArray(course.id, ids),
    });

    if (classes.length !== ids.length) {
      const firstMissing = ids.find((id) => !classes.some((d) => d.id === id));
      throw new NeuronError(
        `Could not find Class with id ${firstMissing}`,
        NeuronErrorCodes.NOT_FOUND,
      );
    }

    return classes;
  }

  async getClass(id: string): Promise<Class> {
    const classes = await this.retrieveFullClasses({
      where: eq(course.id, id),
    });

    if (classes.length !== 1) {
      throw new NeuronError(
        `Could not find Class with id ${id}`,
        NeuronErrorCodes.NOT_FOUND,
      );
    }

    return classes[0]!;
  }

  async createClass(classCreate: CreateClassOutput): Promise<string> {
    const { schedules, ...dbClassCreate } = classCreate;

    return this.db.transaction(async (tx: Transaction) => {
      // Insert class itself
      const [row] = await tx
        .insert(course)
        .values(dbClassCreate)
        .returning({ id: course.id });

      // Insert schedules
      await this.insertSchedules(
        tx,
        row!.id,
        schedules,
        await this.getTermDates(tx, dbClassCreate.termId),
      );

      return row!.id;
    });
  }

  async updateClass(classUpdate: UpdateClassOutput): Promise<void> {
    const {
      id,
      addedSchedules,
      updatedSchedules,
      deletedSchedules,
      ...dbClassUpdate
    } = classUpdate;

    await this.db.transaction(async (tx: Transaction) => {
      const [courseTerm] = await tx
        .select({ termId: course.termId })
        .from(course)
        .where(eq(course.id, id));

      if (!courseTerm) {
        throw new NeuronError(
          "Class does not exist",
          NeuronErrorCodes.BAD_REQUEST,
        );
      }

      // Lock term before course -> schedule, matching cascading term deletion
      // and assignment notification checks.
      const [originalTerm] = await tx
        .select({
          published: term.published,
          startDate: term.startDate,
          endDate: term.endDate,
        })
        .from(term)
        .where(eq(term.id, courseTerm.termId))
        .for("share");

      if (!originalTerm) {
        throw new NeuronError(
          "Term does not exist",
          NeuronErrorCodes.BAD_REQUEST,
        );
      }

      const originalClass = (
        await tx.select().from(course).where(eq(course.id, id)).for("update")
      )[0];

      if (!originalClass) {
        throw new NeuronError(
          "Class does not exist",
          NeuronErrorCodes.BAD_REQUEST,
        );
      }

      // Update class itself
      let updatedImage = originalClass.image;
      if (Object.values(dbClassUpdate).some((value) => value !== undefined)) {
        const row = await tx
          .update(course)
          .set(dbClassUpdate)
          .where(eq(course.id, id))
          .returning({
            id: course.id,
            image: course.image,
          });

        if (row.length !== 1) {
          throw new NeuronError(
            "Failed to update Class",
            NeuronErrorCodes.INTERNAL_SERVER_ERROR,
          );
        }

        updatedImage = row[0]!.image;
      }

      // Published recurrence is fixed. Schedule holidays can still cancel future shifts.
      if (
        originalClass.published &&
        (addedSchedules.length > 0 ||
          deletedSchedules.length > 0 ||
          updatedSchedules.some(
            (s) =>
              s.effectiveEnd !== undefined ||
              s.effectiveStart !== undefined ||
              s.rule !== undefined ||
              s.localStartTime !== undefined ||
              s.localEndTime !== undefined,
          ))
      ) {
        throw new NeuronError(
          "Schedule recurrence cannot be changed for a published class.",
          NeuronErrorCodes.BAD_REQUEST,
        );
      }

      const termDates: TermDates = {
        startDate: originalTerm.startDate,
        endDate: originalTerm.endDate,
      };

      // Update schedules
      const updatedScheduleAssignments = await this.updateSchedules(
        tx,
        id,
        updatedSchedules,
        deletedSchedules,
        termDates,
      );

      // Insert schedules
      await this.insertSchedules(tx, id, addedSchedules, termDates);

      // Delete schedules
      if (deletedSchedules.length > 0) {
        await tx
          .delete(schedule)
          .where(
            and(
              eq(schedule.courseId, id),
              inArray(schedule.id, deletedSchedules),
            ),
          );
      }

      await this.enqueueScheduleAssignments(
        tx,
        updatedScheduleAssignments,
        originalClass.published && originalTerm.published,
      );

      const oldImageKey = originalClass.image;
      if (oldImageKey && oldImageKey !== updatedImage) {
        await this.jobService.run(
          DELETE_IMAGE_JOB_NAME,
          { imageKey: oldImageKey },
          { transaction: tx },
        );
      }
    });
  }

  async deleteClass(classId: string): Promise<void> {
    await this.db.transaction(async (tx: Transaction) => {
      const [row] = await tx
        .select({ image: course.image })
        .from(course)
        .where(eq(course.id, classId))
        .for("update");

      if (!row) {
        throw new NeuronError(
          "Failed to delete Class",
          NeuronErrorCodes.INTERNAL_SERVER_ERROR,
        );
      }

      await tx.delete(course).where(eq(course.id, classId));

      const deletedImageKey = row.image;
      if (deletedImageKey) {
        await this.jobService.run(
          DELETE_IMAGE_JOB_NAME,
          { imageKey: deletedImageKey },
          { transaction: tx },
        );
      }
    });
  }

  publishClass(classId: string): Promise<void> {
    return this.publishDraft(classId, "direct");
  }

  private async publishDraft(
    classId: string,
    mode: "direct" | "bulk",
  ): Promise<void> {
    return await this.db.transaction(async (tx: Transaction) => {
      const [publication] = await tx
        .select({ published: course.published, termId: course.termId })
        .from(course)
        .where(eq(course.id, classId))
        .for("update");
      if (!publication) {
        // A draft selected for the batch may be deleted before we lock it.
        if (mode === "bulk") return;
        throw new NeuronError(
          `Could not find Class with id ${classId}`,
          NeuronErrorCodes.NOT_FOUND,
        );
      }
      if (publication.published) return;

      const schedulesToPublish = await tx.query.schedule.findMany({
        where: eq(schedule.courseId, classId),
        orderBy: asc(schedule.id),
        with: { blackouts: true },
      });
      if (schedulesToPublish.length === 0) {
        // A draft can lose its last schedule between batch selection and the row lock.
        if (mode === "bulk") return;
        throw new NeuronError(
          "Add at least one schedule before publishing this class.",
          NeuronErrorCodes.BAD_REQUEST,
        );
      }
      // Calendar edits lock every course before writing. Read the term only
      // after locking this course, without taking a term lock in reverse order.
      const term = await this.termService.getTerm(publication.termId, tx);
      for (const schedule of schedulesToPublish) {
        // schedule start/end dates override term start/end dates
        const startDate = schedule.effectiveStart ?? term.startDate;
        const endDate = schedule.effectiveEnd ?? term.endDate;

        const occurrences = expandScheduleOccurrences(
          buildScheduleRuleFromRRule(schedule.rrule),
          startDate,
          endDate,
          [...term.holidays, ...schedule.blackouts],
        );

        for (const dt of occurrences) {
          await this.shiftService.createShift(
            {
              scheduleId: schedule.id,
              date: dt.toPlainDate(),
              startAt: dt.toInstant(),
              endAt: dt.add({ minutes: schedule.durationMinutes }).toInstant(),
            },
            tx,
          );
        }
      }

      await tx
        .update(course)
        .set({ published: true })
        .where(eq(course.id, classId));
    });
  }

  async publishAllClasses(): Promise<void> {
    const courseIds = await this.db
      .select({ id: course.id })
      .from(course)
      .where(
        and(
          eq(course.published, false),
          exists(
            this.db
              .select({ id: schedule.id })
              .from(schedule)
              .where(eq(schedule.courseId, course.id)),
          ),
        ),
      );

    if (courseIds.length === 0) return;

    const outcomes = await Promise.allSettled(
      courseIds.map(({ id }) => this.publishDraft(id, "bulk")),
    );
    const failures = outcomes.flatMap((outcome, index) =>
      outcome.status === "rejected"
        ? [
            new Error(`Failed to publish class ${courseIds[index]!.id}`, {
              cause: outcome.reason,
            }),
          ]
        : [],
    );
    if (failures.length > 0) {
      throw new NeuronError(
        `Failed to publish ${failures.length} of ${courseIds.length} classes.`,
        NeuronErrorCodes.INTERNAL_SERVER_ERROR,
        new AggregateError(failures),
      );
    }
  }

  async retrieveFullClasses({
    where,
    limit,
    offset,
  }: {
    where: SQL<unknown>;
    withTotalCount?: boolean;
    limit?: number;
    offset?: number;
  }): Promise<Class[]> {
    // Pre-filter course IDs using the standard query builder so that
    // joins (e.g. on term.published) resolve correctly. Drizzle's
    // relational findMany aliases tables, which breaks raw column refs.
    let idsQuery = this.db
      .select({ id: course.id })
      .from(course)
      .where(where)
      .$dynamic();

    if (
      !hasPermission({
        user: this.currentSessionService.getUser(),
        permission: { terms: ["view-unpublished"] },
      })
    ) {
      idsQuery = idsQuery
        .innerJoin(term, eq(course.termId, term.id))
        .where(and(where, eq(term.published, true)));
    }

    idsQuery = idsQuery.orderBy(asc(course.id));

    if (limit !== undefined) {
      idsQuery = idsQuery.limit(limit);
    }

    if (offset !== undefined) {
      idsQuery = idsQuery.offset(offset);
    }

    const matchedIds = await idsQuery.then((q) => q.map((r) => r.id));
    if (matchedIds.length === 0) return [];

    const courses = await this.db.query.course.findMany({
      where: inArray(course.id, matchedIds),
      orderBy: [asc(course.id)],
      with: {
        schedules: {
          with: {
            blackouts: true,
            volunteers: true,
            instructors: true,
          },
        },
      },
    });

    // Get instructors and volunteers for schedules
    const instructorIds = uniqueDefined(
      courses.flatMap((course) =>
        course.schedules.flatMap((schedule) =>
          schedule.instructors.map((i) => i.instructorUserId),
        ),
      ),
    );
    const instructors = toMap(await this.userService.getUsers(instructorIds));
    const volunteerIds = uniqueDefined(
      courses.flatMap((course) =>
        course.schedules.flatMap((schedule) =>
          schedule.volunteers.map((volunteer) => volunteer.volunteerUserId),
        ),
      ),
    );
    const volunteers = toMap(
      await this.volunteerService.getVolunteers(volunteerIds),
    );

    return courses.map((course) =>
      buildClass(
        course,
        course.schedules.map((schedule) =>
          buildSchedule(
            schedule,
            buildScheduleRuleFromRRule(schedule.rrule),
            schedule.instructors.map(
              (ins) => instructors.get(ins.instructorUserId)!,
            ),
            schedule.volunteers.map(
              (volunteer) => volunteers.get(volunteer.volunteerUserId)!,
            ),
          ),
        ),
      ),
    );
  }

  private async getTermDates(
    tx: Transaction,
    termId: string,
  ): Promise<TermDates> {
    const [row] = await tx
      .select({ startDate: term.startDate, endDate: term.endDate })
      .from(term)
      .where(eq(term.id, termId));
    if (!row) {
      throw new NeuronError(
        `Could not find Term with id ${termId}`,
        NeuronErrorCodes.NOT_FOUND,
      );
    }
    return row;
  }

  private async updateSchedules(
    tx: Transaction,
    classId: string,
    schedules: UpdateScheduleInput[],
    deletedSchedules: string[],
    termDates: TermDates,
  ): Promise<ScheduleAssignmentChange[]> {
    const ids = [...schedules.map((s) => s.id), ...deletedSchedules];
    if (ids.length === 0) return [];
    const assignments: ScheduleAssignmentChange[] = [];
    const originalSchedules = await tx
      .select()
      .from(schedule)
      .where(and(eq(schedule.courseId, classId), inArray(schedule.id, ids)));

    // IN returns each owned row once, including when an ID appears in both lists.
    if (originalSchedules.length !== ids.length) {
      throw new NeuronError(
        "Each schedule must belong to this class and appear only once.",
        NeuronErrorCodes.BAD_REQUEST,
      );
    }

    const originalSchedulesById = new Map(
      originalSchedules.map((s) => [s.id, s]),
    );

    // Update schedules
    for (const updateSchedule of schedules) {
      const {
        id,
        rule,
        localStartTime,
        localEndTime,
        addedVolunteerUserIds,
        removedVolunteerUserIds,
        addedInstructorUserIds,
        removedInstructorUserIds,
        holidays,
        ...scheduleUpdate
      } = updateSchedule;
      const originalSchedule = originalSchedulesById.get(id);
      if (!originalSchedule) {
        throw new NeuronError(
          "Failed to update schedule",
          "INTERNAL_SERVER_ERROR",
        );
      }

      // undefined keeps the saved date; null unsets it to follow the term.
      if (
        scheduleUpdate.effectiveStart !== undefined ||
        scheduleUpdate.effectiveEnd !== undefined
      ) {
        assertValidDateRange(
          scheduleUpdate.effectiveStart === undefined
            ? originalSchedule.effectiveStart
            : scheduleUpdate.effectiveStart,
          scheduleUpdate.effectiveEnd === undefined
            ? originalSchedule.effectiveEnd
            : scheduleUpdate.effectiveEnd,
          termDates,
        );
      }

      // Assignment and holiday edits only touch their own tables. Even
      // round-tripping an unchanged rule can lose details of the stored RRULE.
      const patch: Partial<typeof schedule.$inferInsert> = scheduleUpdate;
      if (rule || localStartTime || localEndTime) {
        const originalRule = buildScheduleRuleFromRRule(originalSchedule.rrule);
        if (rule || localStartTime) {
          patch.rrule = buildRRuleFromScheduleRule({
            ...(rule ?? originalRule),
            localStartTime:
              localStartTime?.toString() ?? originalRule.localStartTime,
            tzid: NEURON_TIMEZONE,
          }).toString();
        }
        if (localStartTime || localEndTime) {
          const start = Temporal.PlainTime.from(originalRule.localStartTime);
          const end =
            localEndTime ??
            start.add({ minutes: originalSchedule.durationMinutes });
          patch.durationMinutes = assertPositiveDuration(
            (localStartTime ?? start).until(end).total("minutes"),
          );
        }
      }

      if (Object.values(patch).some((value) => value !== undefined)) {
        const updated = await tx
          .update(schedule)
          .set(patch)
          .where(and(eq(schedule.courseId, classId), eq(schedule.id, id)))
          .returning({ id: schedule.id });

        if (updated.length !== 1) {
          throw new NeuronError(
            "Failed to update schedule",
            NeuronErrorCodes.INTERNAL_SERVER_ERROR,
          );
        }
      }

      if (holidays !== undefined) {
        await tx.delete(blackout).where(eq(blackout.scheduleId, id));
        await this.insertScheduleHolidays(tx, id, holidays);
        if (holidays.length) {
          const affected = await tx
            .select({ shiftId: shift.id })
            .from(shift)
            .where(
              and(
                eq(shift.scheduleId, id),
                not(shift.canceled),
                gt(shift.startAt, Temporal.Now.instant()),
                or(...holidays.map((h) => between(shift.date, h.from, h.to))),
              ),
            )
            .orderBy(asc(shift.startAt));
          for (const { shiftId } of affected) {
            await this.shiftService.cancelShift(
              { shiftId, cancelReason: "This class is not held on this date." },
              tx,
            );
          }
        }
      }

      // Insert volunteers to schedule
      if (addedVolunteerUserIds.length > 0) {
        await this.ensureUsersAreRole(
          tx,
          Role.volunteer,
          addedVolunteerUserIds,
        );
        const insertedAssignments = await tx
          .insert(volunteerToSchedule)
          .values(
            addedVolunteerUserIds?.map((volunteerId) => ({
              scheduleId: id,
              volunteerUserId: volunteerId,
            })),
          )
          .onConflictDoNothing({
            target: [
              volunteerToSchedule.volunteerUserId,
              volunteerToSchedule.scheduleId,
            ],
          })
          .returning({
            scheduleId: volunteerToSchedule.scheduleId,
            volunteerUserId: volunteerToSchedule.volunteerUserId,
          });
        assignments.push(
          ...insertedAssignments.map((assignment) => ({
            ...assignment,
            change: "added" as const,
          })),
        );
      }

      // Remove volunteers from schedule
      if (removedVolunteerUserIds.length > 0) {
        const removedAssignments = await tx
          .delete(volunteerToSchedule)
          .where(
            and(
              eq(volunteerToSchedule.scheduleId, id),
              inArray(
                volunteerToSchedule.volunteerUserId,
                removedVolunteerUserIds,
              ),
            ),
          )
          .returning({
            scheduleId: volunteerToSchedule.scheduleId,
            volunteerUserId: volunteerToSchedule.volunteerUserId,
          });
        assignments.push(
          ...removedAssignments.map((assignment) => ({
            ...assignment,
            change: "removed" as const,
          })),
        );
      }

      // Insert instructors to schedule
      if (addedInstructorUserIds.length > 0) {
        await this.ensureUsersAreRole(
          tx,
          Role.instructor,
          addedInstructorUserIds,
        );
        await tx
          .insert(instructorToSchedule)
          .values(
            addedInstructorUserIds?.map((instructorId) => ({
              scheduleId: id,
              instructorUserId: instructorId,
            })),
          )
          .onConflictDoNothing({
            target: [
              instructorToSchedule.instructorUserId,
              instructorToSchedule.scheduleId,
            ],
          });
      }

      // Remove instructors from schedule
      if (removedInstructorUserIds.length > 0) {
        await tx
          .delete(instructorToSchedule)
          .where(
            and(
              eq(instructorToSchedule.scheduleId, id),
              inArray(
                instructorToSchedule.instructorUserId,
                removedInstructorUserIds,
              ),
            ),
          );
      }
    }

    return assignments;
  }

  private async insertScheduleHolidays(
    tx: Transaction,
    scheduleId: string,
    holidays: NonNullable<CreateScheduleInput["holidays"]>,
  ) {
    if (holidays.length)
      await tx.insert(blackout).values(
        holidays.map(({ from, to }) => ({
          scheduleId,
          startsOn: from,
          endsOn: to,
        })),
      );
  }

  private async insertSchedules(
    tx: Transaction,
    courseId: string,
    schedules: CreateScheduleInput[],
    termDates: TermDates,
  ): Promise<void> {
    // Insert schedules
    for (const scheduleCreate of schedules) {
      const {
        volunteerUserIds,
        instructorUserIds,
        localEndTime,
        localStartTime,
        rule,
        holidays,
        ...scheduleData
      } = scheduleCreate;

      assertValidDateRange(
        scheduleData.effectiveStart,
        scheduleData.effectiveEnd,
        termDates,
      );

      const rruleObject = buildRRuleFromScheduleRule({
        ...rule,
        localStartTime: localStartTime.toString(),
        tzid: NEURON_TIMEZONE,
      });

      const row = await tx
        .insert(schedule)
        .values({
          courseId,
          durationMinutes: assertPositiveDuration(
            localStartTime.until(localEndTime).total("minutes"),
          ),
          rrule: rruleObject.toString(),
          ...scheduleData,
        })
        .returning({ id: schedule.id })
        .then((rows) => rows[0]);

      if (!row) {
        throw new NeuronError(
          "Failed to save Class",
          NeuronErrorCodes.INTERNAL_SERVER_ERROR,
        );
      }

      await this.insertScheduleHolidays(tx, row.id, holidays ?? []);
      // Insert volunteers to schedule
      if (volunteerUserIds.length > 0) {
        await this.ensureUsersAreRole(tx, Role.volunteer, volunteerUserIds);
        await tx.insert(volunteerToSchedule).values(
          volunteerUserIds.map((volunteerId) => ({
            scheduleId: row.id,
            volunteerUserId: volunteerId,
          })),
        );
      }

      // Insert instructors to schedule
      if (instructorUserIds.length > 0) {
        await this.ensureUsersAreRole(tx, Role.instructor, instructorUserIds);
        await tx.insert(instructorToSchedule).values(
          instructorUserIds.map((instructorId) => ({
            scheduleId: row.id,
            instructorUserId: instructorId,
          })),
        );
      }
    }
  }

  private async enqueueScheduleAssignments(
    tx: Transaction,
    assignments: ScheduleAssignmentChange[],
    shouldNotify: boolean,
  ): Promise<void> {
    if (!shouldNotify || assignments.length === 0) return;

    const changes = new Map<string, ScheduleAssignmentChange>();
    for (const assignment of assignments) {
      const key = `${assignment.scheduleId}:${assignment.volunteerUserId}`;
      // Insert then remove in one save is a net-zero change.
      if (changes.has(key)) changes.delete(key);
      else changes.set(key, assignment);
    }
    for (const assignment of changes.values()) {
      await this.jobService.run(
        NOTIFY_SCHEDULE_ASSIGNMENT_JOB_NAME,
        assignment,
        { transaction: tx },
      );
    }
  }

  private async ensureUsersAreRole(
    tx: Transaction,
    role: Role,
    userIds: string[],
  ): Promise<void> {
    const users = await tx
      .select({ id: user.id })
      .from(user)
      .where(and(eq(user.role, role), inArray(user.id, userIds)));

    if (users.length !== userIds.length) {
      throw new NeuronError(
        `All assigned ${role}s must have the ${role} role.`,
        NeuronErrorCodes.BAD_REQUEST,
      );
    }
  }
}
