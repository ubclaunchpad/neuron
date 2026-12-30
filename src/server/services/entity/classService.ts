import {
  buildScheduleRuleFromRRule,
  buildRRuleFromScheduleRule,
  expandScheduleOccurrences,
  planMeeting,
  type Meeting,
} from "./scheduleRule";
import {
  sql,
  and,
  asc,
  lte,
  not,
  eq,
  exists,
  gt,
  inArray,
  type SQL,
} from "drizzle-orm";

import {
  assertOwned,
  assertValidDateRange,
  invalid,
  emptyImpact,
  lockUpcomingShifts,
  reviewChanges,
  cancelRemaining,
  assertReviewed,
  type UpcomingShift,
} from "./scheduleChanges";
import type { Holiday } from "@/models/api/term";
import {
  duration,
  localTime,
  prepareSchedule,
  planNewSchedule,
  resolveScheduleEdit,
  scheduleStatus,
} from "./scheduleEdit";
import { formatDate } from "@/lib/date-format";
import { formatScheduleLabel } from "@/lib/schedule-fmt";
import { timeZoneLabel } from "@/lib/time-zone";
import { canEditClasses, canViewUnpublishedTerms } from "./shiftQueries";
import { Role } from "@/models/interfaces";
import type {
  ClassRequest,
  CreateClassOutput,
  UpdateClassOutput,
} from "@/models/api/class";
import {
  type UpdateScheduleInput,
  type ShiftImpact,
} from "@/models/api/schedule";
import {
  getListClass,
  type ListClass,
  buildClass,
  type Class,
  type ClassResponse,
} from "@/models/class";
import { buildSchedule, type ScheduleRule } from "@/models/schedule";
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
  type TermDB,
} from "@/server/db/schema";
import { NeuronError, NeuronErrorCodes } from "@/server/errors/neuron-error";
import { groupBy, toMap, uniqueDefined } from "@/utils/arrayUtils";
import type { ICurrentSessionService } from "@/server/services/currentSessionService";
import { DELETE_IMAGE_JOB_NAME } from "@/server/jobs/definitions/delete-image.job";
import {
  NOTIFY_SCHEDULE_ASSIGNMENT_JOB_NAME,
  type ScheduleAssignmentChange,
} from "@/server/jobs/definitions/notify-schedule-assignment.job";
import type { IJobService } from "../jobService";
import type { IShiftService, ShiftMove } from "./shiftService";
import type { ITermService } from "./termService";
import type { IUserService } from "./userService";
import type { IVolunteerService } from "./volunteerService";

type PreparedSchedule = ReturnType<typeof prepareSchedule>;
type ScheduleName = { label: string; timeZone: string };
type ClassQuery = { where: SQL; limit?: number; offset?: number };

export interface IClassService {
  getClassesForSelect(): Promise<{ id: string; name: string }[]>;
  getClassesForRequest(
    listRequest: ClassRequest,
  ): Promise<ClassResponse<ListClass>>;
  getClasses(ids: string[]): Promise<Class[]>;
  getClass(id: string): Promise<Class>;
  createClass(classCreate: CreateClassOutput): Promise<string>;
  previewClass(input: UpdateClassOutput): Promise<ShiftImpact>;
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

  private canEditClasses() {
    return canEditClasses(this.currentSessionService.getUser());
  }

  private visibleClassFilter() {
    const viewer = this.currentSessionService.getUser();
    return and(
      canEditClasses(viewer) ? undefined : eq(course.published, true),
      canViewUnpublishedTerms(viewer)
        ? undefined
        : inArray(
            course.termId,
            this.db
              .select({ id: term.id })
              .from(term)
              .where(eq(term.published, true)),
          ),
    );
  }

  async getClassesForSelect(): Promise<{ id: string; name: string }[]> {
    return this.db
      .select({ id: course.id, name: course.name })
      .from(course)
      .where(this.visibleClassFilter())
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
      where: and(eq(course.termId, termData.id), this.visibleClassFilter()),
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
    await this.setStatus(classes);
    return { classes: classes.map(getListClass), term: termData };
  }

  // One narrow query for the whole list. Only a summary leaves the server.
  private async setStatus(classes: Class[]) {
    const published = classes.filter((cls) => cls.published);
    const ids = published.flatMap((cls) => cls.schedules.map((s) => s.id));
    if (!ids.length) return;
    const rows = await this.db
      .select({
        scheduleId: shift.scheduleId,
        date: shift.date,
        startAt: shift.startAt,
        endAt: shift.endAt,
      })
      .from(shift)
      .where(and(not(shift.canceled), inArray(shift.scheduleId, ids)))
      .orderBy(shift.date);
    const bySchedule = groupBy(rows, (row) => row.scheduleId);
    const now = Temporal.Now.instant();
    for (const { schedules } of published) {
      for (const slot of schedules)
        slot.status = scheduleStatus(slot, bySchedule.get(slot.id) ?? [], now);
      schedules.sort(
        (a, b) => Number(a.status?.ended) - Number(b.status?.ended),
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

      const scheduleIds: string[] = [];
      for (const slot of schedules)
        scheduleIds.push(
          await this.insertSchedule(
            tx,
            row!.id,
            prepareSchedule(slot, calendar),
          ),
        );
      await this.planDrafts(tx, inArray(schedule.id, scheduleIds), calendar);

      return row!.id;
    });
  }

  async updateClass(input: UpdateClassOutput): Promise<void> {
    await this.saveClass(input, false);
  }

  previewClass(input: UpdateClassOutput) {
    return this.saveClass(input, true);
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

  private async saveClass(input: UpdateClassOutput, preview: boolean) {
    const {
      id,
      revision,
      reviewed,
      endedSchedules = [],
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
      const impact = emptyImpact(calendar.published);
      const updatedIds = updatedSchedules.map((s) => s.id);
      const endedIds = endedSchedules.map((s) => s.id);
      const ids = [...deletedSchedules, ...endedIds, ...updatedIds];
      const schedules = ids.length
        ? await tx.query.schedule.findMany({
            where: and(eq(schedule.courseId, id), inArray(schedule.id, ids)),
            with: { blackouts: true, volunteers: true, instructors: true },
          })
        : [];
      const byId = new Map(schedules.map((s) => [s.id, s]));
      // A schedule that keeps some shifts can be edited in the same save.
      const endedNow = endedSchedules.filter((s) => !s.after).map((s) => s.id);
      assertOwned([...deletedSchedules, ...endedIds], byId, "schedule");
      assertOwned(
        [...deletedSchedules, ...endedNow, ...updatedIds],
        byId,
        "schedule",
      );
      if (row.published && deletedSchedules.length)
        invalid(
          "Cancel a published schedule's remaining shifts instead of deleting it.",
        );
      if (!row.published && endedSchedules.length)
        invalid("Edit or remove draft schedules directly.");
      if (!row.published && deletedSchedules.length)
        await this.guardDraft(tx, deletedSchedules);
      const assignments: ScheduleAssignmentChange[] = [];
      // A save can cancel some of a schedule's shifts and move the rest. Use
      // one name for both, from before either.
      const cancellations = new Map<
        string,
        { rule: ScheduleRule; name: ScheduleName; lastDay?: string }
      >();

      for (const { id: scheduleId, after, reason } of endedSchedules) {
        const upcoming = await lockUpcomingShifts(
          tx,
          eq(shift.scheduleId, scheduleId),
        );
        const shifts = upcoming.filter((s) => !after || s.date > after);
        const [first] = shifts;
        if (!first)
          invalid(
            "This schedule has no shifts left to cancel. Reload the editor and try again.",
          );
        const rule = buildScheduleRuleFromRRule(byId.get(scheduleId)!.rrule);
        const name = this.nameSchedule(rule, upcoming);
        cancellations.set(scheduleId, { rule, name, lastDay: after });
        await reviewChanges(tx, impact, [{ kind: "cancel", ...name, shifts }]);
        if (preview) continue;
        await cancelRemaining(
          this.shiftService,
          {
            shifts,
            schedule: `${name.label} ${timeZoneLabel(name.timeZone)}`,
            reason,
          },
          tx,
        );
        await tx
          .update(schedule)
          .set({ endedFrom: first.date })
          .where(eq(schedule.id, scheduleId));
      }

      let changed = Boolean(
        addedSchedules.length ||
        deletedSchedules.length ||
        endedSchedules.length,
      );
      for (const update of updatedSchedules) {
        const old = byId.get(update.id)!;
        const cancellation = cancellations.get(old.id);
        const oldRule =
          cancellation?.rule ?? buildScheduleRuleFromRRule(old.rrule);
        const { localStartTime, localEndTime, timeAfter, ...rest } = update;
        const edit = resolveScheduleEdit(
          { ...old, rule: oldRule },
          // Published shifts can already run at more than one time, so a new
          // time is compared with each of them instead of the saved rule.
          row.published ? rest : update,
          calendar,
        );
        if (row.published && edit.daysChanged)
          invalid(
            "The days and time zone of a published schedule can't change. Cancel its remaining shifts and add a new schedule.",
          );
        const timingChanged = edit.daysChanged || edit.timesChanged;
        if (timingChanged) await this.guardDraft(tx, [old.id]);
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
        const moved =
          row.published && (localStartTime ?? localEndTime ?? timeAfter)
            ? await this.moveSchedule(tx, oldRule, update, {
                impact,
                preview,
                name: cancellation?.name,
                lastDay: cancellation?.lastDay,
              })
            : undefined;
        const changedFrom = moved?.from;
        if (!timingChanged && !changedFrom && !staffChanged && !countChanged)
          continue;
        changed = true;
        if (
          row.published &&
          !(await this.hasUpcomingShift(tx, old.id, cancellation?.lastDay))
        )
          invalid("This schedule has ended. Add a new one instead.");
        // Volunteers added below hear about the new time in their first email.
        if (changedFrom && !preview) {
          for (const volunteerUserId of nextVolunteers.ids)
            if (volunteers.includes(volunteerUserId))
              assignments.push({
                scheduleId: old.id,
                volunteerUserId,
                change: "changed",
                changedFrom,
              });
          for (const instructorUserId of nextInstructors.ids)
            assignments.push({
              scheduleId: old.id,
              instructorUserId,
              change: "changed",
              // A new instructor needs every shift, not only the moved ones.
              changedFrom: instructors.includes(instructorUserId)
                ? changedFrom
                : undefined,
            });
        }
        if (staffChanged)
          await this.validateStaff(
            tx,
            update.addedVolunteerUserIds,
            update.addedInstructorUserIds,
          );
        if (preview) continue;
        if (timingChanged || countChanged)
          await tx
            .update(schedule)
            .set(
              timingChanged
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
        if (moved) await this.shiftService.notifyMovedShifts(moved.moves, tx);
      }
      if (row.published && addedSchedules.length) {
        const holidays = await tx
          .select({ startsOn: blackout.startsOn, endsOn: blackout.endsOn })
          .from(blackout)
          .where(eq(blackout.termId, calendar.id));
        const now = Temporal.Now.instant();
        for (const addition of addedSchedules) {
          const { slot, meetings, dates } = planNewSchedule(
            prepareSchedule(addition, calendar),
            calendar,
            holidays,
            now,
          );
          const { localStartTime: start, localEndTime: end } = addition;
          impact.changes.push({
            kind: "create",
            label: formatScheduleLabel(slot.rule, start, end),
            time: { start: start.toString(), end: end.toString() },
            timeZone: slot.rule.tzid,
            shifts: dates.map((date) => ({
              date,
              openRequests: 0,
              coveredBy: [],
              attendance: 0,
            })),
          });
          if (preview) {
            await this.validateStaff(
              tx,
              slot.volunteerUserIds,
              slot.instructorUserIds,
            );
            continue;
          }
          const scheduleId = await this.insertSchedule(tx, id, slot);
          await this.materialize(tx, scheduleId, meetings);
          for (const volunteerUserId of slot.volunteerUserIds)
            assignments.push({ scheduleId, volunteerUserId, change: "added" });
          for (const instructorUserId of slot.instructorUserIds)
            assignments.push({
              scheduleId,
              instructorUserId,
              change: "changed",
              addedDates: dates,
            });
        }
      } else if (!preview) {
        const edited = updatedSchedules.map((s) => s.id);
        for (const slot of addedSchedules)
          edited.push(
            await this.insertSchedule(tx, id, prepareSchedule(slot, calendar)),
          );
        if (!row.published)
          await this.planDrafts(tx, inArray(schedule.id, edited), calendar);
        if (deletedSchedules.length)
          await tx
            .delete(schedule)
            .where(inArray(schedule.id, deletedSchedules));
      }
      // Without a starting point, a retry could add a second schedule.
      if (impact.changes.length && revision === undefined)
        invalid("Reload the editor before changing a published schedule.");
      if (preview) return impact;
      assertReviewed(impact, reviewed);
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
      return impact;
    });
  }

  /** Names a published schedule by the shifts it has left, in date order. */
  private nameSchedule(
    rule: ScheduleRule,
    upcoming: UpcomingShift[],
  ): ScheduleName {
    const next = upcoming[0]!;
    return {
      label: formatScheduleLabel(
        // The rule can still list dates that were cancelled.
        rule.type === "single"
          ? { ...rule, extraDates: upcoming.map(({ date }) => date) }
          : rule,
        localTime(next.startAt, rule.tzid),
        localTime(next.endAt, rule.tzid),
      ),
      timeZone: rule.tzid,
    };
  }

  private async hasUpcomingShift(
    tx: Transaction,
    scheduleId: string,
    lastDay?: string,
  ) {
    return !!(await tx.query.shift.findFirst({
      columns: { id: true },
      where: and(
        eq(shift.scheduleId, scheduleId),
        not(shift.canceled),
        gt(shift.startAt, Temporal.Now.instant()),
        lastDay ? lte(shift.date, lastDay) : undefined,
      ),
    }));
  }

  /**
   * Moves a published schedule's upcoming shifts to a new time, all of them or
   * those after a day. They keep their IDs, coverage and check-ins. Returns what
   * moved, if anything, and the first day it did.
   */
  private async moveSchedule(
    tx: Transaction,
    oldRule: ScheduleRule,
    {
      id: scheduleId,
      localStartTime,
      localEndTime,
      timeAfter,
    }: UpdateScheduleInput,
    {
      impact,
      preview,
      lastDay,
      name,
    }: {
      impact: ShiftImpact;
      preview: boolean;
      lastDay?: string;
      name?: ScheduleName;
    },
  ): Promise<{ from: string; moves: ShiftMove[] } | undefined> {
    const upcoming = await lockUpcomingShifts(
      tx,
      and(
        eq(shift.scheduleId, scheduleId),
        lastDay ? lte(shift.date, lastDay) : undefined,
      ),
    );
    const [next] = upcoming;
    if (!next) invalid("This schedule has ended. Add a new one instead.");
    const affected = upcoming.filter((s) => !timeAfter || s.date > timeAfter);
    // Unless this save cancels the shifts that would have moved.
    if (!affected.length && !lastDay)
      invalid(
        "This schedule has no shifts after that date. Choose an earlier one.",
      );
    const timeZone = oldRule.tzid;
    const start = localStartTime ?? localTime(next.startAt, timeZone);
    const end = localEndTime ?? localTime(next.endAt, timeZone);
    const durationMinutes = duration(start, end);
    const moved = affected.filter(
      (s) =>
        !(
          localTime(s.startAt, timeZone).equals(start) &&
          localTime(s.endAt, timeZone).equals(end)
        ),
    );
    const [first] = moved;
    if (!first) {
      // Saving would look like it postponed a change that still goes ahead.
      if (timeAfter && affected.length)
        invalid(
          `The shifts after ${formatDate(Temporal.PlainDate.from(timeAfter))} already run at this time. To delay a planned change, keep the current time and save first.`,
        );
      return;
    }
    const rule = { ...oldRule, localStartTime: start.toString() };
    const moves = moved.map(({ id, date, startAt, endAt }) => {
      const meeting = planMeeting(
        rule,
        Temporal.PlainDate.from(date),
        durationMinutes,
      );
      return {
        id,
        startAt: meeting.startAt.toInstant(),
        endAt: meeting.endAt.toInstant(),
        previousStartAt: startAt,
        previousEndAt: endAt,
      };
    });
    if (
      Temporal.Instant.compare(moves[0]!.startAt, Temporal.Now.instant()) <= 0
    )
      invalid(
        `The new time has already passed on ${formatDate(Temporal.PlainDate.from(first.date))}. Choose a later date.`,
      );
    await reviewChanges(tx, impact, [
      {
        kind: "move",
        ...(name ?? this.nameSchedule(oldRule, upcoming)),
        time: { start: start.toString(), end: end.toString() },
        shifts: moved,
      },
    ]);
    if (!preview) {
      await this.shiftService.moveShifts(moves, tx);
      await tx
        .update(schedule)
        .set({
          durationMinutes,
          rrule: buildRRuleFromScheduleRule(rule).toString(),
        })
        .where(eq(schedule.id, scheduleId));
    }
    return { from: first.date, moves };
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
    meetings: Meeting[],
  ) {
    await this.shiftService.createShifts(
      scheduleId,
      meetings.map(({ date, startAt, endAt }) => ({
        date,
        startAt: startAt.toInstant(),
        endAt: endAt.toInstant(),
      })),
      tx,
    );
  }

  /**
   * The meetings publishing would create. Saving a draft runs it too, so a time
   * that can't be published is refused in the editor and not when the whole term
   * goes out.
   */
  private async planDrafts(tx: Transaction, where: SQL, calendar: TermDB) {
    const drafts = await tx.query.schedule.findMany({
      where,
      orderBy: asc(schedule.id),
      with: { blackouts: true },
    });
    if (!drafts.length) return [];
    const termHolidays = await tx.query.blackout.findMany({
      where: eq(blackout.termId, calendar.id),
    });
    return drafts.map((draft) => {
      const startDate = draft.effectiveStart ?? calendar.startDate;
      const endDate = draft.effectiveEnd ?? calendar.endDate;
      assertValidDateRange(startDate, endDate, calendar);
      const rule = buildScheduleRuleFromRRule(draft.rrule);
      return {
        scheduleId: draft.id,
        meetings: expandScheduleOccurrences(rule, startDate, endDate, [
          ...termHolidays,
          ...draft.blackouts,
        ]).map((date) => planMeeting(rule, date, draft.durationMinutes)),
      };
    });
  }

  async deleteClass(classId: string): Promise<void> {
    await this.db.transaction(async (tx: Transaction) => {
      const locked = await this.lockClass(tx, classId);
      if (!locked) invalid("Class does not exist.");
      const { row } = locked;
      if (row.published)
        invalid(
          "Published classes keep their history. Cancel their remaining shifts instead.",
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
      const locked = await this.lockClass(tx, classId);
      if (!locked) {
        // A draft selected for the batch may be deleted before we lock it.
        if (mode === "bulk") return;
        throw new NeuronError(
          `Could not find Class with id ${classId}`,
          NeuronErrorCodes.NOT_FOUND,
        );
      }
      const { row: publication, calendar } = locked;
      if (publication.published) return;

      const drafts = await this.planDrafts(
        tx,
        eq(schedule.courseId, classId),
        calendar,
      );
      if (drafts.length === 0) {
        // A draft can lose its last schedule between batch selection and the row lock.
        if (mode === "bulk") return;
        throw new NeuronError(
          "Add at least one schedule before publishing this class.",
          NeuronErrorCodes.BAD_REQUEST,
        );
      }
      for (const { scheduleId, meetings } of drafts)
        await this.materialize(tx, scheduleId, meetings);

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
      where: and(where, this.visibleClassFilter()),
      orderBy: asc(course.id),
      limit,
      offset,
      with: {
        schedules: {
          orderBy: asc(schedule.id),
          with: {
            blackouts: true,
            // Only editors need schedule assignments, including ended schedules.
            // Other viewers get their effective roster through shift.byId.
            volunteers: {
              where: this.canEditClasses() ? undefined : sql`false`,
            },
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
    await this.setStatus(classes);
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
    await this.shiftService.syncUpcomingStaff(id, tx);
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
      const userId =
        "instructorUserId" in assignment
          ? assignment.instructorUserId
          : assignment.volunteerUserId;
      const key = `${assignment.scheduleId}:${userId}`;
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
