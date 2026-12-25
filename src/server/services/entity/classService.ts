import {
  buildScheduleRuleFromRRule,
  buildRRuleFromScheduleRule,
  expandScheduleOccurrences,
} from "./scheduleRule";
import {
  sql,
  and,
  asc,
  lte,
  gt,
  not,
  between,
  or,
  eq,
  exists,
  inArray,
  type SQL,
} from "drizzle-orm";

import {
  assertOwned,
  assertValidDateRange,
  invalid,
  type TermDates,
} from "./scheduleChanges";
import { hasRemainingSchedule } from "./classQueries";
import type { Holiday } from "@/models/api/term";
import {
  prepareSchedule,
  resolveScheduleEdit,
  scheduleWindow,
} from "./scheduleEdit";
import { NEURON_TIMEZONE } from "@/lib/constants";
import { hasPermission } from "@/lib/auth/extensions/permissions";
import { Role } from "@/models/interfaces";
import type {
  ClassRequest,
  CreateClassOutput,
  UpdateClassOutput,
} from "@/models/api/class";
import { type UpdateScheduleInput } from "@/models/api/schedule";
import {
  getListClass,
  type ListClass,
  buildClass,
  type Class,
  type ClassResponse,
} from "@/models/class";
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

type PreparedSchedule = ReturnType<typeof prepareSchedule>;
type ClassQuery = { where: SQL; limit?: number; offset?: number };

export interface IClassService {
  getClassesForSelect(): Promise<{ id: string; name: string }[]>;
  getClassesForRequest(
    listRequest: ClassRequest,
  ): Promise<ClassResponse<ListClass>>;
  getClasses(ids: string[]): Promise<Class[]>;
  getClass(id: string): Promise<Class>;
  createClass(classCreate: CreateClassOutput): Promise<string>;
  updateClass(classUpdate: UpdateClassOutput): Promise<void>;
  deleteClass(classId: string): Promise<void>;
  publishClass(classId: string): Promise<void>;
  publishAllClasses(): Promise<void>;
  retrieveFullClasses(input: ClassQuery): Promise<Class[]>;
}

function mergeStaff(saved: string[], added: string[], removed: string[]) {
  const current = new Set(saved);
  const additions = new Set(added);
  const removals = new Set(removed);
  if (additions.size !== added.length || removals.size !== removed.length)
    invalid("Conflicting or duplicate staff changes.");
  for (const id of additions) {
    if (current.has(id) && removals.has(id))
      invalid("Conflicting or duplicate staff changes.");
    current.add(id);
  }
  // Adding and removing a previously unassigned person is a no-op.
  for (const id of removals) current.delete(id);
  return {
    ids: [...current],
    changed:
      current.size !== saved.length || saved.some((id) => !current.has(id)),
  };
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

  private visibleTermFilter() {
    if (
      hasPermission({
        user: this.currentSessionService.getUser(),
        permission: { terms: ["view-unpublished"] },
      })
    )
      return undefined;
    return inArray(
      course.termId,
      this.db
        .select({ id: term.id })
        .from(term)
        .where(eq(term.published, true)),
    );
  }

  async getClassesForSelect(): Promise<{ id: string; name: string }[]> {
    return this.db
      .select({ id: course.id, name: course.name })
      .from(course)
      .where(this.visibleTermFilter())
      .orderBy(course.name);
  }

  async getClassesForRequest({
    term: termId,
  }: ClassRequest): Promise<ClassResponse<ListClass>> {
    const termData =
      termId === "current"
        ? await this.termService.getCurrentTerm()
        : await this.termService.getTerm(termId);
    if (!termData) {
      throw new NeuronError(
        "No current term found",
        NeuronErrorCodes.NOT_FOUND,
      );
    }

    // A list has no rosters or holiday editors. Avoid hydrating those relations
    // and fetching the same term once per class.
    const courses = await this.db.query.course.findMany({
      where: and(eq(course.termId, termData.id), this.visibleTermFilter()),
      orderBy: asc(course.id),
      with: { schedules: { orderBy: asc(schedule.id) } },
    });
    const classes = courses.map((row) =>
      buildClass(
        row,
        row.schedules.map((slot) =>
          buildSchedule(slot, buildScheduleRuleFromRRule(slot.rrule)),
        ),
      ),
    );
    await this.setWindows(classes.map((cls) => ({ cls, calendar: termData })));
    return { classes: classes.map(getListClass), term: termData };
  }

  // Explicit schedules display their live dates. A stopped recurring schedule
  // needs only its last live date. Active weekly/monthly schedules need neither.
  private async setWindows(rows: { cls: Class; calendar: TermDates }[]) {
    const published = rows.filter(({ cls }) => cls.published);
    const slots = published.flatMap(({ cls }) => cls.schedules);
    const singles = slots
      .filter((s) => s.rule.type === "single")
      .map((s) => s.id);
    const stopped = slots
      .filter((s) => s.endedFrom && s.rule.type !== "single")
      .map((s) => s.id);
    const dates = new Map<string, string[]>();
    if (singles.length || stopped.length) {
      const groups = await this.db
        .select({
          id: shift.scheduleId,
          dates: sql<string[]>`coalesce(
            json_agg(${shift.date} order by ${shift.date}) filter (where ${inArray(shift.scheduleId, singles)}),
            json_build_array(max(${shift.date}))
          )`,
        })
        .from(shift)
        .where(
          and(
            not(shift.canceled),
            inArray(shift.scheduleId, [...singles, ...stopped]),
          ),
        )
        .groupBy(shift.scheduleId);
      for (const group of groups) dates.set(group.id, group.dates);
    }
    const today = Temporal.Now.plainDateISO(NEURON_TIMEZONE).toString();
    for (const { cls, calendar } of published) {
      for (const slot of cls.schedules) {
        slot.window = scheduleWindow(
          slot,
          calendar,
          today,
          dates.get(slot.id) ?? [],
        );
      }
      cls.schedules.sort(
        (a, b) => Number(a.window?.ended) - Number(b.window?.ended),
      );
    }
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
    const [cls] = await this.getClasses([id]);
    return cls!;
  }

  async createClass(classCreate: CreateClassOutput): Promise<string> {
    const { schedules, ...dbClassCreate } = classCreate;

    return this.db.transaction(async (tx: Transaction) => {
      const [calendar] = await tx
        .select()
        .from(term)
        .where(eq(term.id, dbClassCreate.termId))
        .for("share");
      if (!calendar) invalid("Term does not exist.");
      // Insert class itself
      const [row] = await tx
        .insert(course)
        .values(dbClassCreate)
        .returning({ id: course.id });

      for (const slot of schedules)
        await this.insertSchedule(tx, row!.id, prepareSchedule(slot, calendar));

      return row!.id;
    });
  }

  // Never lock a child before its parent. A term writer takes FOR UPDATE
  // while independent classes in the same term can share this lock.
  private async lockClass(tx: Transaction, id: string) {
    const owner = await tx.query.course.findFirst({
      where: eq(course.id, id),
      columns: { termId: true },
    });
    if (!owner) return;
    const [calendar] = await tx
      .select()
      .from(term)
      .where(eq(term.id, owner.termId))
      .for("share");
    if (!calendar) return;
    const [row] = await tx
      .select()
      .from(course)
      .where(and(eq(course.id, id), eq(course.termId, calendar.id)))
      .for("update");
    if (row) return { row, calendar };
  }

  async updateClass(input: UpdateClassOutput): Promise<void> {
    const {
      id,
      revision,
      addedSchedules,
      updatedSchedules,
      deletedSchedules,
      ...metadata
    } = input;
    return this.db.transaction(async (tx) => {
      const locked = await this.lockClass(tx, id);
      if (!locked) invalid("Class does not exist.");
      const { row, calendar } = locked;
      if (revision !== undefined && revision !== row.revision)
        invalid("This class changed. Reload the editor before saving.");
      const ids = [...deletedSchedules, ...updatedSchedules.map((s) => s.id)];
      const schedules = ids.length
        ? await tx.query.schedule.findMany({
            where: and(eq(schedule.courseId, id), inArray(schedule.id, ids)),
            with: { blackouts: true, volunteers: true, instructors: true },
          })
        : [];
      const byId = new Map(schedules.map((s) => [s.id, s]));
      assertOwned(ids, byId, "schedule");
      if (row.published && (deletedSchedules.length || addedSchedules.length))
        invalid("Choose an effective date to change published schedules.");
      if (!row.published && deletedSchedules.length)
        await this.guardDraft(tx, deletedSchedules);
      const assignments: ScheduleAssignmentChange[] = [];
      let changed = Boolean(addedSchedules.length || deletedSchedules.length);
      for (const update of updatedSchedules) {
        const old = byId.get(update.id)!;
        const edit = resolveScheduleEdit(old, update, calendar);
        if (!row.published && (edit.timingChanged || edit.holidaysChanged))
          await this.guardDraft(tx, [old.id]);
        const volunteers = old.volunteers.map((v) => v.volunteerUserId);
        const instructors = old.instructors.map((i) => i.instructorUserId);
        const nextVolunteers = mergeStaff(
          volunteers,
          update.addedVolunteerUserIds,
          update.removedVolunteerUserIds,
        );
        const nextInstructors = mergeStaff(
          instructors,
          update.addedInstructorUserIds,
          update.removedInstructorUserIds,
        );
        const staffChanged = nextVolunteers.changed || nextInstructors.changed;
        const countChanged =
          edit.data.preferredVolunteerCount !== old.preferredVolunteerCount;
        if (
          !edit.timingChanged &&
          !edit.holidaysChanged &&
          !staffChanged &&
          !countChanged
        )
          continue;
        changed = true;
        if (row.published && edit.timingChanged)
          invalid("Choose an effective date to change published schedules.");
        if (
          row.published &&
          (old.endedFrom ||
            (old.effectiveEnd ?? calendar.endDate) <
              Temporal.Now.plainDateISO(NEURON_TIMEZONE).toString()) &&
          !(
            await tx
              .select({ id: schedule.id })
              .from(schedule)
              .where(and(eq(schedule.id, old.id), hasRemainingSchedule(tx)))
              .limit(1)
          ).length
        )
          invalid("This schedule has ended. Edit its successor.");
        if (row.published && edit.holidaysChanged && edit.holidays.length) {
          const affected = await tx
            .select({ shiftId: shift.id })
            .from(shift)
            .where(
              and(
                eq(shift.scheduleId, old.id),
                lte(shift.date, edit.data.effectiveEnd ?? calendar.endDate),
                not(shift.canceled),
                gt(shift.startAt, Temporal.Now.instant()),
                or(
                  ...edit.holidays.map((h) =>
                    between(shift.date, h.startsOn, h.endsOn),
                  ),
                ),
              ),
            )
            .orderBy(shift.id)
            .for("update");
          for (const { shiftId } of affected)
            await this.shiftService.cancelShift(
              { shiftId, cancelReason: "This class is not held on this date." },
              tx,
            );
        }
        if (staffChanged)
          await this.validateStaff(
            tx,
            update.addedVolunteerUserIds,
            update.addedInstructorUserIds,
          );
        if (edit.timingChanged || countChanged)
          await tx
            .update(schedule)
            .set(
              edit.timingChanged
                ? {
                    ...edit.data,
                    rrule: edit.ruleChanged
                      ? buildRRuleFromScheduleRule(edit.rule).toString()
                      : undefined,
                  }
                : {
                    preferredVolunteerCount: edit.data.preferredVolunteerCount,
                  },
            )
            .where(eq(schedule.id, old.id));
        if (edit.holidaysChanged) {
          await tx.delete(blackout).where(eq(blackout.scheduleId, old.id));
          await this.insertScheduleHolidays(tx, old.id, edit.holidays);
        }
        if (staffChanged) await this.updateStaff(tx, update, assignments);
      }
      for (const slot of addedSchedules)
        await this.insertSchedule(tx, id, prepareSchedule(slot, calendar));
      if (deletedSchedules.length)
        await tx.delete(schedule).where(inArray(schedule.id, deletedSchedules));
      if (
        changed ||
        Object.entries(metadata).some(
          ([key, value]) =>
            value !== undefined && row[key as keyof typeof metadata] !== value,
        )
      ) {
        await tx
          .update(course)
          .set({ ...metadata, revision: row.revision + 1 })
          .where(eq(course.id, id));
      }
      await this.enqueueScheduleAssignments(
        tx,
        assignments,
        row.published && calendar.published,
      );
      if (
        row.image &&
        metadata.image !== undefined &&
        metadata.image !== row.image
      ) {
        await this.jobService.run(
          DELETE_IMAGE_JOB_NAME,
          { imageKey: row.image },
          { transaction: tx },
        );
      }
    });
  }

  private async guardDraft(tx: Transaction, ids: string[]) {
    await tx
      .select({ id: schedule.id })
      .from(schedule)
      .where(inArray(schedule.id, ids))
      .orderBy(schedule.id)
      .for("update");
    if (
      await tx.query.shift.findFirst({ where: inArray(shift.scheduleId, ids) })
    )
      invalid(
        "A draft schedule already has shifts. Review its history before editing or deleting it.",
      );
  }

  private async materialize(
    tx: Transaction,
    scheduleId: string,
    minutes: number,
    dates: Temporal.ZonedDateTime[],
  ) {
    for (const dt of dates) {
      await this.shiftService.createShift(
        {
          scheduleId,
          date: dt.toPlainDate(),
          startAt: dt.toInstant(),
          endAt: dt.add({ minutes }).toInstant(),
        },
        tx,
      );
    }
  }

  async deleteClass(classId: string): Promise<void> {
    await this.db.transaction(async (tx: Transaction) => {
      const locked = await this.lockClass(tx, classId);
      if (!locked) invalid("Class does not exist.");
      const { row } = locked;
      if (row.published)
        invalid(
          "Published classes retain their history. End their schedules instead.",
        );
      const slots = await tx
        .select({ id: schedule.id })
        .from(schedule)
        .where(eq(schedule.courseId, classId));
      await this.guardDraft(
        tx,
        slots.map((s) => s.id),
      );
      if (
        await tx.query.shift.findFirst({ where: eq(shift.courseId, classId) })
      )
        invalid("This draft has shift history and cannot be deleted.");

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
      const publication = (await this.lockClass(tx, classId))?.row;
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
      const term = await this.termService.getTerm(publication.termId, tx);
      for (const schedule of schedulesToPublish) {
        // schedule start/end dates override term start/end dates
        const startDate = schedule.effectiveStart ?? term.startDate;
        const endDate = schedule.effectiveEnd ?? term.endDate;

        assertValidDateRange(startDate, endDate, term);
        const occurrences = expandScheduleOccurrences(
          buildScheduleRuleFromRRule(schedule.rrule),
          startDate,
          endDate,
          [...term.holidays, ...schedule.blackouts],
        );

        await this.materialize(
          tx,
          schedule.id,
          schedule.durationMinutes,
          occurrences,
        );
      }

      await tx
        .update(course)
        .set({ published: true, revision: publication.revision + 1 })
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
  }: ClassQuery): Promise<Class[]> {
    const courses = await this.db.query.course.findMany({
      where: and(where, this.visibleTermFilter()),
      orderBy: asc(course.id),
      limit,
      offset,
      with: {
        term: { columns: { startDate: true, endDate: true } },
        schedules: {
          orderBy: asc(schedule.id),
          with: {
            blackouts: true,
            volunteers: true,
            instructors: true,
          },
        },
      },
    });

    if (!courses.length) return [];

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

    const classes = courses.map((course) =>
      buildClass(
        course,
        course.schedules.map((schedule) => {
          const rule = buildScheduleRuleFromRRule(schedule.rrule);
          return buildSchedule(
            schedule,
            rule,
            schedule.instructors.map(
              (ins) => instructors.get(ins.instructorUserId)!,
            ),
            schedule.volunteers.map(
              (volunteer) => volunteers.get(volunteer.volunteerUserId)!,
            ),
          );
        }),
      ),
    );
    await this.setWindows(
      classes.map((cls, i) => ({ cls, calendar: courses[i]!.term })),
    );
    return classes;
  }

  private async updateStaff(
    tx: Transaction,
    update: UpdateScheduleInput,
    assignments: ScheduleAssignmentChange[],
  ) {
    const {
      id,
      addedVolunteerUserIds,
      removedVolunteerUserIds,
      addedInstructorUserIds,
      removedInstructorUserIds,
    } = update;
    const added = await this.addStaff(
      tx,
      id,
      addedVolunteerUserIds,
      addedInstructorUserIds,
    );
    for (const { volunteerUserId } of added)
      assignments.push({ scheduleId: id, volunteerUserId, change: "added" });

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
        .returning({ volunteerUserId: volunteerToSchedule.volunteerUserId });
      for (const { volunteerUserId } of removedAssignments)
        assignments.push({
          scheduleId: id,
          volunteerUserId,
          change: "removed",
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

  private async validateStaff(
    tx: Transaction,
    volunteers: string[],
    instructors: string[],
  ) {
    await this.ensureUsersAreRole(tx, Role.volunteer, volunteers);
    await this.ensureUsersAreRole(tx, Role.instructor, instructors);
  }

  private async addStaff(
    tx: Transaction,
    scheduleId: string,
    volunteers: string[],
    instructors: string[],
  ) {
    const added = volunteers.length
      ? await tx
          .insert(volunteerToSchedule)
          .values(
            volunteers.map((volunteerUserId) => ({
              scheduleId,
              volunteerUserId,
            })),
          )
          .onConflictDoNothing()
          .returning({ volunteerUserId: volunteerToSchedule.volunteerUserId })
      : [];
    if (instructors.length) {
      await tx
        .insert(instructorToSchedule)
        .values(
          instructors.map((instructorUserId) => ({
            scheduleId,
            instructorUserId,
          })),
        )
        .onConflictDoNothing();
    }
    return added;
  }

  private async insertScheduleHolidays(
    tx: Transaction,
    scheduleId: string,
    holidays: Holiday[],
  ) {
    if (holidays.length)
      await tx.insert(blackout).values(
        holidays.map(({ startsOn, endsOn }) => ({
          scheduleId,
          startsOn,
          endsOn,
        })),
      );
  }

  private async insertSchedule(
    tx: Transaction,
    courseId: string,
    {
      rule,
      holidays,
      volunteerUserIds,
      instructorUserIds,
      ...fields
    }: PreparedSchedule,
  ) {
    await this.validateStaff(tx, volunteerUserIds, instructorUserIds);
    const [row] = await tx
      .insert(schedule)
      .values({
        courseId,
        ...fields,
        rrule: buildRRuleFromScheduleRule(rule).toString(),
      })
      .returning({ id: schedule.id });
    if (!row)
      throw new NeuronError(
        "Failed to save Class",
        NeuronErrorCodes.INTERNAL_SERVER_ERROR,
      );
    await this.insertScheduleHolidays(tx, row.id, holidays);
    await this.addStaff(tx, row.id, volunteerUserIds, instructorUserIds);
    return row.id;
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
    if (!userIds.length) return;
    const users = await tx
      .select({ id: user.id })
      .from(user)
      .where(and(eq(user.role, role), inArray(user.id, userIds)));

    if (users.length !== userIds.length) {
      const missing = userIds.find((id) => !users.some((u) => u.id === id));
      if (!missing) invalid(`Remove duplicate ${role} assignments.`);
      const person = await tx.query.user.findFirst({
        where: eq(user.id, missing),
        columns: { name: true, lastName: true },
      });
      throw new NeuronError(
        `All assigned ${role}s must have the ${role} role. Remove or replace ${person ? person.name + " " + person.lastName : "the missing user"} in the schedule.`,
        NeuronErrorCodes.BAD_REQUEST,
      );
    }
  }
}
