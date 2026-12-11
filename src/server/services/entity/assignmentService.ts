import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { hasPermission } from "@/lib/auth/extensions/permissions";
import {
  assignmentAvailability,
  assignmentOccurrences,
  overlappingAssignment,
  type AssignmentOccurrence,
} from "@/lib/assignment-occurrences";
import { buildAssignmentSchedules } from "@/lib/assignment-schedules";
import { NEURON_TIMEZONE } from "@/lib/constants";
import { Temporal } from "@/lib/temporal";
import type {
  AssignmentCandidate,
  AssignmentSchedulesResult,
  AssignmentVolunteer,
} from "@/models/assignment";
import type {
  AssignmentCandidatesInput,
  SetAssignedInput,
} from "@/models/api/assignment";
import { getSingleClass } from "@/models/class";
import { buildVolunteer } from "@/models/volunteer";
import {
  blackout,
  course,
  coursePreference,
  coverageRequest,
  schedule,
  shift,
  term,
  user,
  volunteerToSchedule,
  volunteerUserView,
} from "@/server/db/schema";
import type { Drizzle, Transaction } from "@/server/db";
import type { ICurrentSessionService } from "../currentSessionService";
import type { IClassService } from "./classService";

async function loadAssignmentData(db: Drizzle | Transaction) {
  const [rows, people, rosters, preferences, blackouts, canceled, coverage] =
    await Promise.all([
      db
        .select({ schedule, cls: course, term })
        .from(schedule)
        .innerJoin(course, eq(schedule.courseId, course.id))
        .innerJoin(term, eq(course.termId, term.id)),
      db.select().from(volunteerUserView),
      db.select().from(volunteerToSchedule),
      db.select().from(coursePreference),
      db.select().from(blackout),
      db
        .select({ scheduleId: shift.scheduleId, date: shift.date })
        .from(shift)
        .where(eq(shift.canceled, true)),
      db
        .select({
          scheduleId: shift.scheduleId,
          date: shift.date,
          startAt: shift.startAt,
          endAt: shift.endAt,
          name: course.name,
          requestingId: coverageRequest.requestingVolunteerUserId,
          coveringId: coverageRequest.coveredByVolunteerUserId,
        })
        .from(coverageRequest)
        .innerJoin(shift, eq(coverageRequest.shiftId, shift.id))
        .innerJoin(course, eq(shift.courseId, course.id))
        .where(
          and(
            eq(coverageRequest.status, "resolved"),
            eq(shift.canceled, false),
          ),
        ),
    ]);
  return {
    rows,
    people: people.map(buildVolunteer),
    rosters,
    preferences,
    blackouts,
    canceled,
    coverage,
  };
}
type AssignmentData = Awaited<ReturnType<typeof loadAssignmentData>>;
type ScheduleRow = AssignmentData["rows"][number];

function assignmentContext(data: AssignmentData, target: ScheduleRow) {
  const occurrences = new Map<string, AssignmentOccurrence[]>();
  const rowById = new Map(data.rows.map((row) => [row.schedule.id, row]));
  const getOccurrences = (row: ScheduleRow) => {
    let result = occurrences.get(row.schedule.id);
    if (!result) {
      result = assignmentOccurrences({
        ...row.schedule,
        termStart: row.term.startDate,
        termEnd: row.term.endDate,
        blackouts: data.blackouts.filter(
          (b) => b.termId === row.term.id || b.scheduleId === row.schedule.id,
        ),
        canceledDates: data.canceled
          .filter((s) => s.scheduleId === row.schedule.id)
          .map((s) => s.date),
      });
      occurrences.set(row.schedule.id, result);
    }
    return result;
  };
  const targetOccurrences = getOccurrences(target);
  const people = new Map(data.people.map((person) => [person.id, person]));
  const personModel = (id: string): AssignmentVolunteer => {
    const person = people.get(id)!;
    return {
      id: person.id,
      name: `${person.preferredName?.trim() ? person.preferredName : person.name} ${person.lastName}`,
      email: person.email,
      image: person.image,
      availability: person.availability,
      preferredTimeCommitmentHours: person.preferredTimeCommitmentHours,
      preferredClassIds: data.preferences
        .filter((p) => p.volunteerUserId === id)
        .map((p) => p.courseId),
    };
  };
  const evaluate = (id: string): AssignmentCandidate => {
    const person = personModel(id);
    const bookings: (AssignmentOccurrence & {
      scheduleId: string;
      name: string;
    })[] = [];
    for (const roster of data.rosters.filter((r) => r.volunteerUserId === id)) {
      const row = rowById.get(roster.scheduleId);
      if (!row) continue;
      for (const occurrence of getOccurrences(row)) {
        if (
          data.coverage.some(
            (c) =>
              c.requestingId === id &&
              c.scheduleId === row.schedule.id &&
              c.date === occurrence.date,
          )
        )
          continue;
        bookings.push({
          ...occurrence,
          scheduleId: row.schedule.id,
          name: row.cls.name,
        });
      }
    }
    for (const cover of data.coverage.filter((c) => c.coveringId === id)) {
      if (
        !bookings.some(
          (b) => b.scheduleId === cover.scheduleId && b.date === cover.date,
        )
      )
        bookings.push({ ...cover });
    }
    const conflict = bookings.find(
      (b) =>
        b.scheduleId !== target.schedule.id &&
        targetOccurrences.some((occurrence) =>
          overlappingAssignment(occurrence, b),
        ),
    );
    const periodBookings = bookings.filter((b) => {
      const date = b.startAt
        .toZonedDateTimeISO(NEURON_TIMEZONE)
        .toPlainDate()
        .toString();
      return date >= target.term.startDate && date <= target.term.endDate;
    });
    const weeks = Math.max(
      1,
      Math.ceil(
        (Temporal.PlainDate.from(target.term.startDate).until(
          Temporal.PlainDate.from(target.term.endDate),
        ).days +
          1) /
          7,
      ),
    );
    const availability = assignmentAvailability(
      person.availability,
      targetOccurrences,
    );
    const active = people.get(id)!.status === "active";
    return {
      volunteer: person,
      availability,
      active,
      preferred: person.preferredClassIds.includes(target.cls.id),
      conflict: conflict && {
        scheduleId: conflict.scheduleId,
        name: conflict.name,
        startAt: conflict.startAt.toString(),
        endAt: conflict.endAt.toString(),
      },
      weeklyCount: Number((periodBookings.length / weeks).toFixed(1)),
      weeklyHours: Number(
        (
          periodBookings.reduce(
            (hours, b) =>
              hours +
              (b.endAt.epochMilliseconds - b.startAt.epochMilliseconds) /
                3_600_000,
            0,
          ) / weeks
        ).toFixed(1),
      ),
      canAssign: active && !conflict,
      requiresAvailabilityOverride: availability !== "available",
      requiresOverstaffingOverride:
        data.rosters.filter((r) => r.scheduleId === target.schedule.id)
          .length >= target.schedule.preferredVolunteerCount,
    };
  };
  return { evaluate, personModel };
}

function revision(row: ScheduleRow, volunteerIds: string[]) {
  return createHash("sha256")
    .update(
      JSON.stringify([
        row.cls.updatedAt.toString(),
        row.schedule.rrule,
        row.schedule.durationMinutes,
        row.schedule.preferredVolunteerCount,
        [...volunteerIds].sort(),
      ]),
    )
    .digest("hex");
}

export class AssignmentService {
  constructor(
    private readonly deps: {
      db: Drizzle;
      classService: IClassService;
      currentSessionService: ICurrentSessionService;
    },
  ) {}

  private authorize() {
    const person = this.deps.currentSessionService.requireUser();
    if (
      person.status !== "active" ||
      !hasPermission({ user: person, permission: { classes: ["update"] } })
    )
      throw new TRPCError({ code: "FORBIDDEN" });
  }

  async schedules(termId: string): Promise<AssignmentSchedulesResult> {
    this.authorize();
    const { classes } = await this.deps.classService.getClassesForRequest({
      term: termId,
    });
    const schedules = buildAssignmentSchedules(classes.map(getSingleClass));
    const data = await loadAssignmentData(this.deps.db);
    const assignedInfo: AssignmentSchedulesResult["assignedInfo"] = {};
    const volunteerMap = new Map<string, AssignmentVolunteer>();
    for (const row of data.rows.filter((r) => r.term.id === termId)) {
      const context = assignmentContext(data, row);
      assignedInfo[row.schedule.id] = data.rosters
        .filter((r) => r.scheduleId === row.schedule.id)
        .map((r) => context.evaluate(r.volunteerUserId));
      for (const candidate of assignedInfo[row.schedule.id]!)
        volunteerMap.set(candidate.volunteer.id, candidate.volunteer);
    }
    return {
      termId,
      schedules: schedules.map((item) => ({
        ...item,
        volunteerIds: data.rosters
          .filter((r) => r.scheduleId === item.scheduleId)
          .map((r) => r.volunteerUserId),
      })),
      volunteers: [...volunteerMap.values()],
      assignedInfo,
    };
  }

  async candidates(input: AssignmentCandidatesInput) {
    this.authorize();
    const data = await loadAssignmentData(this.deps.db);
    const target = data.rows.find((r) => r.schedule.id === input.scheduleId);
    if (!target)
      throw new TRPCError({
        code: "NOT_FOUND",
        message: "Schedule not found.",
      });
    await this.deps.classService.getClass(target.cls.id);
    const context = assignmentContext(data, target);
    const assignedIds = new Set(
      data.rosters
        .filter((r) => r.scheduleId === input.scheduleId)
        .map((r) => r.volunteerUserId),
    );
    const matches = data.people
      .filter(
        (person) =>
          person.status === "active" &&
          !assignedIds.has(person.id) &&
          `${person.name} ${person.lastName} ${person.preferredName ?? ""} ${person.email}`
            .toLowerCase()
            .includes(input.search.toLowerCase()),
      )
      .map((person) => context.evaluate(person.id));
    const availableCount = matches.filter(
      (candidate) =>
        candidate.availability === "available" && !candidate.conflict,
    ).length;
    const rank = (candidate: AssignmentCandidate) =>
      candidate.conflict
        ? 3
        : candidate.availability === "available"
          ? 0
          : candidate.availability === "unknown"
            ? 1
            : 2;
    const filtered = matches
      .filter(
        (candidate) =>
          input.search.length > 0 ||
          input.includeUnavailable ||
          (candidate.availability === "available" && !candidate.conflict),
      )
      .sort(
        (a, b) =>
          Number(b.preferred) - Number(a.preferred) ||
          rank(a) - rank(b) ||
          a.volunteer.name.localeCompare(b.volunteer.name) ||
          a.volunteer.id.localeCompare(b.volunteer.id),
      );
    const offset = input.cursor ?? 0;
    return {
      data: filtered.slice(offset, offset + input.perPage),
      total: filtered.length,
      availableCount,
      unavailableCount: matches.length - availableCount,
      nextCursor:
        offset + input.perPage < filtered.length
          ? offset + input.perPage
          : null,
      workloadPeriod: {
        startsOn: target.term.startDate,
        endsOn: target.term.endDate,
        basis: "weekly-average-over-term" as const,
      },
    };
  }

  async setAssigned(input: SetAssignedInput) {
    this.authorize();
    const { db } = this.deps;
    return db.transaction(async (tx) => {
      const [owner] = await tx
        .select({ classId: schedule.courseId })
        .from(schedule)
        .where(eq(schedule.id, input.scheduleId));
      if (!owner)
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Schedule not found.",
        });
      // Follow the class editor's lock order, then serialize assignments per person.
      await tx
        .select({ id: course.id })
        .from(course)
        .where(eq(course.id, owner.classId))
        .for("update");
      await tx
        .select({ id: schedule.id })
        .from(schedule)
        .where(eq(schedule.id, input.scheduleId))
        .for("update");
      await tx
        .select({ id: user.id })
        .from(user)
        .where(eq(user.id, input.volunteerId))
        .for("update");
      const data = await loadAssignmentData(tx);
      const target = data.rows.find((r) => r.schedule.id === input.scheduleId);
      if (!target)
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Schedule not found.",
        });
      const ids = data.rosters
        .filter((r) => r.scheduleId === input.scheduleId)
        .map((r) => r.volunteerUserId);
      if (
        input.expectedRevision &&
        input.expectedRevision !== revision(target, ids)
      )
        throw new TRPCError({
          code: "CONFLICT",
          message:
            "This roster changed. Refresh before undoing this assignment.",
        });
      const changed = ids.includes(input.volunteerId) !== input.assigned;
      if (changed && input.assigned) {
        if (!data.people.some((p) => p.id === input.volunteerId))
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Choose an active volunteer.",
          });
        const candidate = assignmentContext(data, target).evaluate(
          input.volunteerId,
        );
        if (!candidate.active)
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "This volunteer is not active.",
          });
        if (candidate.conflict)
          throw new TRPCError({
            code: "CONFLICT",
            message: `Overlaps ${candidate.conflict.name} on ${candidate.conflict.startAt}.`,
          });
        if (
          candidate.requiresAvailabilityOverride &&
          !input.overrides.availability
        )
          throw new TRPCError({
            code: "PRECONDITION_FAILED",
            message:
              "Confirm assignment outside the volunteer's stated availability.",
          });
        if (
          candidate.requiresOverstaffingOverride &&
          !input.overrides.overstaffing
        )
          throw new TRPCError({
            code: "PRECONDITION_FAILED",
            message: "Confirm assignment to a fully staffed schedule.",
          });
        await tx
          .insert(volunteerToSchedule)
          .values({
            scheduleId: input.scheduleId,
            volunteerUserId: input.volunteerId,
          })
          .onConflictDoNothing();
        ids.push(input.volunteerId);
      } else if (changed) {
        await tx
          .delete(volunteerToSchedule)
          .where(
            and(
              eq(volunteerToSchedule.scheduleId, input.scheduleId),
              eq(volunteerToSchedule.volunteerUserId, input.volunteerId),
            ),
          );
        ids.splice(ids.indexOf(input.volunteerId), 1);
      }
      if (changed) {
        const [updated] = await tx
          .update(course)
          .set({ updatedAt: Temporal.Now.instant() })
          .where(eq(course.id, owner.classId))
          .returning();
        target.cls = updated!;
      }
      return {
        scheduleId: input.scheduleId,
        volunteerIds: ids,
        assignedCount: ids.length,
        preferredCount: target.schedule.preferredVolunteerCount,
        changed,
        revision: revision(target, ids),
      };
    });
  }
}
