import { and, asc, eq, inArray, sql, type SQL } from "drizzle-orm";
import { RRuleTemporal } from "rrule-temporal";

import { NEURON_TIMEZONE } from "@/lib/constants";
import { hasPermission } from "@/lib/auth/extensions/permissions";
import { Role } from "@/models/interfaces";
import type {
  ClassRequest,
  CreateClassOutput,
  UpdateClassOutput,
} from "@/models/api/class";
import {
  ScheduleType,
  type CreateScheduleInput,
  type UpdateScheduleInput,
  type Weekday,
} from "@/models/api/schedule";
import { buildClass, type Class, type ClassResponse } from "@/models/class";
import { buildSchedule, type ScheduleRule } from "@/models/schedule";
import type { Term } from "@/models/term";
import { type Drizzle, type Transaction } from "@/server/db";
import {
  course,
  term,
  instructorToSchedule,
  schedule,
  scheduleAssignmentRevision,
  user,
  volunteerToSchedule,
} from "@/server/db/schema";
import { NeuronError, NeuronErrorCodes } from "@/server/errors/neuron-error";
import { rejectionReasons, toMap, uniqueDefined } from "@/utils/arrayUtils";
import type { ICurrentSessionService } from "@/server/services/currentSessionService";
import { DELETE_IMAGE_JOB_NAME } from "@/server/jobs/definitions/delete-image.job";
import { NOTIFY_SCHEDULE_ASSIGNMENT_JOB_NAME } from "@/server/jobs/definitions/notify-schedule-assignment.job";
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

type ScheduleAssignmentDelta = {
  scheduleId: string;
  volunteerUserId: string;
  change: "added" | "removed";
};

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

      // Lock term before course -> schedule -> schedule_assignment_revision,
      // matching cascading term deletion and assignment notification checks.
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

      // Cannot add, delete, or update recurrances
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
          "Schedules recurrances can not be changed for a published class.",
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
        termDates,
      );

      // Insert schedules
      const addedScheduleAssignments = await this.insertSchedules(
        tx,
        id,
        addedSchedules,
        termDates,
      );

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
        [...updatedScheduleAssignments, ...addedScheduleAssignments],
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

  async publishClass(classId: string): Promise<void> {
    return await this.db.transaction(async (tx: Transaction) => {
      const [publication] = await tx
        .select({ published: course.published, termId: course.termId })
        .from(course)
        .where(eq(course.id, classId))
        .for("update");
      if (!publication) {
        throw new NeuronError(
          `Could not find Class with id ${classId}`,
          NeuronErrorCodes.NOT_FOUND,
        );
      }
      const term = await this.termService.getTerm(publication.termId, tx);
      if (publication.published) return;

      const schedulesToPublish = await tx
        .select()
        .from(schedule)
        .where(eq(schedule.courseId, classId))
        .orderBy(asc(schedule.id));
      if (schedulesToPublish.length === 0) return;
      for (const schedule of schedulesToPublish) {
        // schedule start/end dates override term start/end dates
        const startDate = schedule.effectiveStart ?? term.startDate;
        const endDate = schedule.effectiveEnd ?? term.endDate;

        const rule = this.buildScheduleRuleFromRRule(schedule.rrule);
        const dtstart = this.toTemporalZonedDateTime(startDate, rule);
        const until = this.toTemporalZonedDateTime(endDate, rule);

        const rrule = this.buildRRuleFromScheduleRule(rule);
        const exDate = this.getExDate(term, rule, dtstart);

        const finishedRule = new RRuleTemporal({
          ...rrule.options(),
          dtstart,
          until,
          exDate,
        });

        // create shifts for all dates in rrule
        const occurrences = finishedRule.all();
        const durationMinutes = schedule.durationMinutes;

        for (const dt of occurrences) {
          // store start/end times in UTC
          await this.shiftService.createShift(
            {
              scheduleId: schedule.id,
              date: dt.toPlainDate(),
              startAt: dt.toInstant(),
              endAt: dt.add({ minutes: durationMinutes }).toInstant(),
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

  private getExDate(
    term: Term,
    rule: ScheduleRule,
    startDate: Temporal.ZonedDateTime,
  ) {
    const exDate: Temporal.ZonedDateTime[] = [];
    for (const holiday of term.holidays) {
      const start = Temporal.PlainDate.from(holiday.startsOn);
      const end = Temporal.PlainDate.from(holiday.endsOn);

      for (
        let d = start;
        Temporal.PlainDate.compare(d, end) <= 0;
        d = d.add({ days: 1 })
      ) {
        exDate.push(
          d.toZonedDateTime({
            plainTime: Temporal.PlainTime.from(rule.localStartTime),
            timeZone: rule.tzid,
          }),
        );
      }
    }
    // prevent start dates from being included in singles
    if (rule.type == ScheduleType.single) {
      exDate.push(startDate);
    }
    return exDate;
  }

  async publishAllClasses(): Promise<void> {
    const courseIds = await this.db
      .select({ id: course.id })
      .from(course)
      .where(eq(course.published, false));

    if (courseIds.length === 0) return;

    const outcomes = await Promise.allSettled(
      courseIds.map(({ id }) => this.publishClass(id)),
    );
    const failures = rejectionReasons(outcomes);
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
            this.buildScheduleRuleFromRRule(schedule.rrule),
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
    termDates: TermDates,
  ): Promise<ScheduleAssignmentDelta[]> {
    if (schedules.length === 0) return [];
    const assignments: ScheduleAssignmentDelta[] = [];
    const originalSchedules = await tx
      .select()
      .from(schedule)
      .where(
        and(
          eq(schedule.courseId, classId),
          inArray(
            schedule.id,
            schedules.map((s) => s.id),
          ),
        ),
      );

    if (originalSchedules.length !== schedules.length) {
      throw new NeuronError(
        "Failed to update schedule",
        "INTERNAL_SERVER_ERROR",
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

      const originalRRruleObject = this.buildScheduleRuleFromRRule(
        originalSchedule.rrule,
      );
      const rruleObject = this.buildRRuleFromScheduleRule({
        ...originalRRruleObject,
        ...rule,
        localStartTime:
          localStartTime?.toString() ?? originalRRruleObject.localStartTime,
        tzid: NEURON_TIMEZONE,
      });

      let durationMinutes = undefined;
      if (localStartTime || localEndTime) {
        // This is what we have to use in case they only updated
        const newStartTime =
          localStartTime ??
          Temporal.PlainTime.from(originalRRruleObject.localStartTime);
        const newEndTime =
          localEndTime ??
          Temporal.PlainTime.from(originalRRruleObject.localStartTime).add(
            Temporal.Duration.from({
              minutes: originalSchedule.durationMinutes,
            }),
          );

        durationMinutes = newStartTime.until(newEndTime).total("minutes");
        assertPositiveDuration(durationMinutes);
      }

      const updated = await tx
        .update(schedule)
        .set({
          durationMinutes,
          rrule: rruleObject.toString(),
          ...scheduleUpdate,
        })
        .where(eq(schedule.id, id))
        .returning({ id: schedule.id });

      if (updated.length != 1) {
        throw new NeuronError(
          "Failed to update schedule",
          "INTERNAL_SERVER_ERROR",
        );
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

  private async insertSchedules(
    tx: Transaction,
    courseId: string,
    schedules: CreateScheduleInput[],
    termDates: TermDates,
  ): Promise<ScheduleAssignmentDelta[]> {
    const assignments: ScheduleAssignmentDelta[] = [];
    // Insert schedules
    for (const scheduleCreate of schedules) {
      const {
        volunteerUserIds,
        instructorUserIds,
        localEndTime,
        localStartTime,
        rule,
        ...scheduleData
      } = scheduleCreate;

      assertValidDateRange(
        scheduleData.effectiveStart,
        scheduleData.effectiveEnd,
        termDates,
      );

      const rruleObject = this.buildRRuleFromScheduleRule({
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

      // Insert volunteers to schedule
      if (volunteerUserIds.length > 0) {
        await this.ensureUsersAreRole(tx, Role.volunteer, volunteerUserIds);
        const insertedAssignments = await tx
          .insert(volunteerToSchedule)
          .values(
            volunteerUserIds.map((volunteerId) => ({
              scheduleId: row.id,
              volunteerUserId: volunteerId,
            })),
          )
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

    return assignments;
  }

  private async enqueueScheduleAssignments(
    tx: Transaction,
    assignments: ScheduleAssignmentDelta[],
    shouldNotify: boolean,
  ): Promise<void> {
    const changes = new Map<string, ScheduleAssignmentDelta>();
    for (const assignment of assignments) {
      const key = `${assignment.scheduleId}:${assignment.volunteerUserId}`;
      // Insert then remove in one save is a net-zero change.
      if (changes.has(key)) changes.delete(key);
      else changes.set(key, assignment);
    }
    const sortedChanges = [...changes.entries()].sort(([a], [b]) =>
      a.localeCompare(b),
    );
    for (const [assignmentKey, assignment] of sortedChanges) {
      if (!shouldNotify) {
        // Hidden edits also bump existing revisions so republishing before
        // a worker tick cannot deliver a stale assignment notice.
        await tx
          .update(scheduleAssignmentRevision)
          .set({ version: sql`${scheduleAssignmentRevision.version} + 1` })
          .where(
            and(
              eq(scheduleAssignmentRevision.scheduleId, assignment.scheduleId),
              eq(
                scheduleAssignmentRevision.volunteerUserId,
                assignment.volunteerUserId,
              ),
            ),
          );
        continue;
      }

      const [revision] = await tx
        .insert(scheduleAssignmentRevision)
        .values({
          scheduleId: assignment.scheduleId,
          volunteerUserId: assignment.volunteerUserId,
          version: 1,
        })
        .onConflictDoUpdate({
          target: [
            scheduleAssignmentRevision.scheduleId,
            scheduleAssignmentRevision.volunteerUserId,
          ],
          set: { version: sql`${scheduleAssignmentRevision.version} + 1` },
        })
        .returning({ version: scheduleAssignmentRevision.version });

      if (!revision) {
        throw new NeuronError(
          "Failed to update schedule assignment revision",
          NeuronErrorCodes.INTERNAL_SERVER_ERROR,
        );
      }

      await this.jobService.run(
        NOTIFY_SCHEDULE_ASSIGNMENT_JOB_NAME,
        {
          scheduleId: assignment.scheduleId,
          volunteerUserId: assignment.volunteerUserId,
          change: assignment.change,
          version: revision.version,
        },
        {
          transaction: tx,
          idempotencyKey: `schedule-assignment:${assignmentKey}:v${revision.version}`,
        },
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

  private readonly PlaceholderDate =
    Temporal.Instant.fromEpochMilliseconds(0).toZonedDateTimeISO("UTC");
  private buildRRuleFromScheduleRule(rule: ScheduleRule): RRuleTemporal {
    // Build base RRule parameters
    const { hour, minute, second } = Temporal.PlainTime.from(
      rule.localStartTime,
    );
    const baseRRuleParams = {
      dtstart: this.PlaceholderDate,
      byHour: [hour],
      byMinute: [minute],
      bySecond: [second],
      tzid: rule.tzid,
    };

    switch (rule.type) {
      case "weekly":
        return new RRuleTemporal({
          ...baseRRuleParams,
          freq: "WEEKLY",
          byDay: [rule.weekday],
          interval: rule.interval,
        });
      case "monthly":
        return new RRuleTemporal({
          ...baseRRuleParams,
          freq: "MONTHLY",
          byDay: [rule.weekday],
          bySetPos: [rule.nth],
        });
      case "single":
        return new RRuleTemporal({
          ...baseRRuleParams,
          freq: "YEARLY",
          count: rule.extraDates.length,
          rDate: rule.extraDates.map((date) =>
            this.toTemporalZonedDateTime(date, rule),
          ),
        });
    }
  }

  private toTemporalZonedDateTime(
    date: string,
    rule: ScheduleRule,
  ): Temporal.ZonedDateTime {
    return Temporal.PlainDate.from(date).toZonedDateTime({
      timeZone: rule.tzid,
      plainTime: Temporal.PlainTime.from(rule.localStartTime),
    });
  }

  private buildScheduleRuleFromRRule(rruleString: string): ScheduleRule {
    const rule = new RRuleTemporal({ rruleString });
    const options = rule.options();

    // Build base schedule rule
    const baseScheduleRule = {
      tzid: NEURON_TIMEZONE,
      localStartTime: new Temporal.PlainTime(
        options.byHour?.[0] ?? 0,
        options.byMinute?.[0] ?? 0,
        options.bySecond?.[0] ?? 0,
      ).toString(),
    };

    switch (options.freq) {
      case "WEEKLY":
        return {
          type: "weekly",
          weekday: (options.byDay?.[0] ?? "SU") as Weekday,
          interval: options.interval ?? 1,
          ...baseScheduleRule,
        };
      case "MONTHLY":
        return {
          type: "monthly",
          weekday: (options.byDay?.[0] ?? "SU") as Weekday,
          nth: options.bySetPos?.[0] ?? 1,
          ...baseScheduleRule,
        };
      case "YEARLY":
        return {
          type: "single",
          extraDates:
            options.rDate?.map((date) => date.toPlainDate().toString()) ?? [],
          ...baseScheduleRule,
        };
      default:
        throw new NeuronError(
          "Unable to build ScheduleRule from RRule",
          NeuronErrorCodes.INTERNAL_SERVER_ERROR,
        );
    }
  }
}
