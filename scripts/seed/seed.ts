import { AVAILABILITY_SLOTS, SLOTS_PER_DAY } from "@/constants";
import { NEURON_TIMEZONE } from "@/lib/constants";
import { CreateClass } from "@/models/api/class";
import { CoverageStatus } from "@/models/api/coverage";
import { AttendanceStatus, Role, UserStatus } from "@/models/interfaces";
import type { NeuronCradle } from "@/server/api/di-container";
import type { Drizzle } from "@/server/db";
import { MigrationsTable } from "@/server/db/migration-config";
import { account } from "@/server/db/schema/auth";
import { notification } from "@/server/db/schema/notification";
import {
  coverageRequest,
  shift,
  shiftAttendance,
  type ShiftDB,
} from "@/server/db/schema/shift";
import {
  coursePreference,
  user,
  volunteer,
  volunteerAvailability,
} from "@/server/db/schema/user";
import { formatDate } from "@/server/lib/temporal";
import { notificationTypes } from "@/server/notifications/registry";
import { provisionUser } from "@/server/services/entity/accountProvisioning";
import { hashPassword } from "better-auth/crypto";
import { eq, sql } from "drizzle-orm";
import {
  admins,
  buildTerms,
  cancellations,
  coverage,
  instructors,
  preferences,
  SEED_PASSWORD,
  seedEmail,
  volunteers,
  type VolunteerKey,
} from "./data";

type SeedDeps = Pick<NeuronCradle, "db" | "termService" | "classService"> & {
  /** Object keys of the stored images, by their name in ./images. */
  images: Map<string, string>;
  now: Temporal.ZonedDateTime;
};

/** A shift of a published class with its scheduled volunteers. */
type SeededShift = ShiftDB & { className: string; roster: VolunteerKey[] };

const volunteerKeys = Object.keys(volunteers) as VolunteerKey[];

/** Also true before the first migration has created any tables. */
export async function isEmpty(db: Drizzle): Promise<boolean> {
  const [row] = await db.execute<{ migrated: boolean }>(
    sql`SELECT to_regclass('public."user"') IS NOT NULL AS migrated`,
  );
  return !row?.migrated || (await db.$count(user)) === 0;
}

/** Deletes every row, keeping the schema and migration history. */
export async function clearDatabase(db: Drizzle): Promise<void> {
  const tables = await db.execute<{ name: string }>(
    sql`SELECT tablename AS name FROM pg_tables
        WHERE schemaname = 'public' AND tablename <> ${MigrationsTable}`,
  );
  await db.execute(
    sql`TRUNCATE ${sql.join(
      tables.map(({ name }) => sql.identifier(name)),
      sql`, `,
    )} RESTART IDENTITY`,
  );
}

/**
 * Fills an empty database. Terms, classes, and shifts go through the services
 * so they match what the app creates. Coverage, cancellations, and attendance
 * are inserted directly: the services only allow them at certain times, and
 * would queue emails.
 */
export async function seedDatabase({
  db,
  termService,
  classService,
  images,
  now,
}: SeedDeps): Promise<void> {
  const userIds = await seedUsers(db);
  const idOf = (key: string) => lookup(userIds, key);

  const classIds = new Map<string, string>();
  // Volunteers answered for every term that has started, so the editor offers
  // earlier hours. The next term is a draft, so it can't be answered until an
  // admin publishes it.
  const startedTermIds: string[] = [];
  const today = now.toPlainDate();
  for (const { classes, ...termInput } of buildTerms(now)) {
    const termId = await termService.createTerm(termInput);
    if (Temporal.PlainDate.compare(termInput.startDate, today) <= 0) {
      startedTermIds.push(termId);
    }

    for (const seedClass of classes) {
      const { image, inPerson, online, levels, draft, schedules, ...details } =
        seedClass;
      const classId = await classService.createClass(
        CreateClass.parse({
          ...details,
          termId,
          image: image && lookup(images, image),
          location: inPerson ?? online,
          locationType: inPerson
            ? "InPerson"
            : online
              ? "MeetingLink"
              : undefined,
          lowerLevel: levels?.[0],
          upperLevel: levels?.[1],
          schedules: schedules.map(
            ({ time, needs, instructors, volunteers, ...schedule }) => ({
              ...schedule,
              localStartTime: time[0],
              localEndTime: time[1],
              preferredVolunteerCount: needs,
              instructorUserIds: instructors.map(idOf),
              volunteerUserIds: volunteers.map(idOf),
            }),
          ),
        }),
      );
      classIds.set(seedClass.name, classId);
      if (!draft) await classService.publishClass(classId);
    }
  }

  await db.insert(coursePreference).values(
    preferences.map((preference) => ({
      volunteerUserId: idOf(preference.volunteer),
      courseId: lookup(classIds, preference.className),
    })),
  );

  await db.insert(volunteerAvailability).values(
    Object.entries(volunteers).flatMap(([key, person]) =>
      "free" in person
        ? startedTermIds.map((termId) => ({
            volunteerUserId: lookup(userIds, key),
            termId,
            slots: availabilityBits(person.free),
            hoursPerWeek: "hours" in person ? person.hours : null,
          }))
        : [],
    ),
  );

  await seedShiftHistory(db, userIds, now.toInstant());
}

async function seedUsers(db: Drizzle): Promise<Map<string, string>> {
  const ids = new Map<string, string>();
  const password = await hashPassword(SEED_PASSWORD);

  const create = async (
    key: string,
    [name, lastName]: readonly [string, string],
    role: Role,
    status: UserStatus = UserStatus.active,
  ) => {
    const { id } = await provisionUser(db, {
      name,
      lastName,
      email: seedEmail(key),
      role,
      status,
      emailVerified: true,
    });
    await db.insert(account).values({
      userId: id,
      accountId: id,
      providerId: "credential",
      password,
    });
    ids.set(key, id);
    return id;
  };

  for (const [key, name] of Object.entries(admins)) {
    await create(key, name, Role.admin);
  }
  for (const [key, name] of Object.entries(instructors)) {
    await create(key, name, Role.instructor);
  }
  for (const [index, [key, person]] of Object.entries(volunteers).entries()) {
    const id = await create(
      key,
      person.name,
      Role.volunteer,
      "status" in person ? person.status : undefined,
    );
    if (!("city" in person)) continue;
    await db
      .update(volunteer)
      .set({
        preferredName:
          "preferredName" in person ? person.preferredName : undefined,
        pronouns: "pronouns" in person ? person.pronouns : undefined,
        bio: "bio" in person ? person.bio : undefined,
        city: person.city,
        province: "BC",
        // 555-01xx numbers are reserved for fiction.
        phoneNumber: `+160455501${String(index).padStart(2, "0")}`,
      })
      .where(eq(volunteer.userId, id));
  }
  return ids;
}

function availabilityBits(free: {
  days: readonly number[];
  from: number;
  to: number;
}): string {
  const slotsPerHour = SLOTS_PER_DAY / 24;
  return Array.from({ length: AVAILABILITY_SLOTS }, (_, slot) => {
    const weekday = Math.floor(slot / SLOTS_PER_DAY) + 1;
    const hour = (slot % SLOTS_PER_DAY) / slotsPerHour;
    return free.days.includes(weekday) && hour >= free.from && hour < free.to
      ? "1"
      : "0";
  }).join("");
}

async function seedShiftHistory(
  db: Drizzle,
  userIds: Map<string, string>,
  now: Temporal.Instant,
): Promise<void> {
  const rows = await db.query.shift.findMany({
    orderBy: (shift, { asc }) => [asc(shift.startAt), asc(shift.id)],
    with: { course: true, schedule: { with: { volunteers: true } } },
  });
  const shifts: SeededShift[] = rows.map(({ course, schedule, ...row }) => ({
    ...row,
    className: course.name,
    // In data order, so who is first does not depend on the query.
    roster: volunteerKeys.filter((key) =>
      schedule.volunteers.some(
        (v) => v.volunteerUserId === lookup(userIds, key),
      ),
    ),
  }));

  /** 0 is the next matching shift, -1 the most recently finished one. */
  const occurrence = (
    matches: (shift: SeededShift) => boolean,
    index: number,
  ): SeededShift => {
    const candidates = shifts.filter(
      (s) =>
        matches(s) &&
        (index < 0 ? isBefore(s.endAt, now) : isBefore(now, s.startAt)),
    );
    const found = candidates.at(index);
    if (!found) throw new Error(`Seed data has no shift at index ${index}`);
    return found;
  };

  const cancelled = cancellations.map(({ className, occurrence: index }) =>
    occurrence((s) => s.className === className, index),
  );
  for (const [i, { reason }] of cancellations.entries()) {
    const { id, startAt } = cancelled[i]!;
    const dayBefore = startAt.subtract({ hours: 24 });
    await db
      .update(shift)
      .set({
        canceled: true,
        cancelReason: reason,
        cancelledByUserId: lookup(userIds, "admin"),
        canceledAt: isBefore(dayBefore, now) ? dayBefore : now,
      })
      .where(eq(shift.id, id));
  }
  const active = shifts.filter((s) => !cancelled.includes(s));

  /** Who attends each shift once resolved coverage is applied. */
  const attending = new Map(active.map((s) => [s.id, [...s.roster]]));
  /** Requesters whose shift passed without anyone covering it. */
  const missed = new Set<string>();
  const notifications: (typeof notification.$inferInsert)[] = [];

  for (const request of coverage) {
    const isCancelled = request.status === CoverageStatus.cancelled;
    const target = occurrence(
      (s) =>
        cancelled.includes(s) === isCancelled &&
        s.className === request.className &&
        s.roster.includes(request.requester),
      request.occurrence,
    );
    const { coveredBy } = request;
    if (coveredBy) {
      const clash = active.find(
        (s) =>
          attending.get(s.id)!.includes(coveredBy) &&
          isBefore(s.startAt, target.endAt) &&
          isBefore(target.startAt, s.endAt),
      );
      if (clash) {
        throw new Error(
          `Seed data: ${coveredBy} cannot cover ${target.className}, they are already at ${clash.className}`,
        );
      }
      attending.set(target.id, [
        ...attending.get(target.id)!.filter((key) => key !== request.requester),
        coveredBy,
      ]);
    }

    const threeDaysBefore = target.startAt.subtract({ hours: 72 });
    const requestedAt = isBefore(threeDaysBefore, now)
      ? threeDaysBefore
      : now.subtract({ hours: 5 });
    const [row] = await db
      .insert(coverageRequest)
      .values({
        shiftId: target.id,
        category: request.category,
        details: request.details,
        comments: request.comments,
        status: request.status,
        requestedAt,
        requestingVolunteerUserId: lookup(userIds, request.requester),
        coveredByVolunteerUserId: coveredBy && lookup(userIds, coveredBy),
      })
      .returning({ id: coverageRequest.id });

    const context = {
      coverageRequestId: row!.id,
      shiftId: target.id,
      className: target.className,
      shiftDate: formatDate(target.startAt),
    };
    if (request.status === CoverageStatus.open) {
      if (request.occurrence < 0) {
        missed.add(attendanceKey(target.id, request.requester));
      }
      const type = notificationTypes["coverage.requested"];
      const ctx = {
        ...context,
        requestingVolunteerName: volunteers[request.requester].name.join(" "),
        reason: request.details,
      };
      notifications.push({
        userId: lookup(userIds, "admin"),
        actorId: lookup(userIds, request.requester),
        type: type.key,
        title: type.title(ctx),
        body: type.body(ctx),
        linkUrl: type.linkUrl(ctx),
        sourceType: type.sourceType,
        sourceId: type.sourceId(ctx),
        createdAt: requestedAt,
        ...readState(request.occurrence < 0, requestedAt),
      });
    } else if (coveredBy) {
      const filledAt = requestedAt.add({ minutes: 45 });
      const type = notificationTypes["coverage.filled-personal"];
      const ctx = {
        ...context,
        coveredByVolunteerName: volunteers[coveredBy].name.join(" "),
      };
      notifications.push({
        userId: lookup(userIds, request.requester),
        actorId: lookup(userIds, coveredBy),
        type: type.key,
        title: type.title(ctx),
        body: type.body(ctx),
        linkUrl: type.linkUrl(ctx),
        sourceType: type.sourceType,
        sourceId: type.sourceId(ctx),
        createdAt: filledAt,
        ...readState(request.occurrence < 0, filledAt),
      });
    }
  }
  await db.insert(notification).values(notifications);

  await db
    .insert(shiftAttendance)
    .values(buildAttendance(active, attending, missed, userIds, now));
}

/** Minutes from the start of a shift to when each status is recorded. */
const RECORDED_AFTER = {
  [AttendanceStatus.present]: -5,
  [AttendanceStatus.late]: 20,
  [AttendanceStatus.excused]: 45,
} as const;

/** Mostly present, with every other outcome appearing regularly. */
function buildAttendance(
  shifts: SeededShift[],
  attending: Map<string, VolunteerKey[]>,
  missed: Set<string>,
  userIds: Map<string, string>,
  now: Temporal.Instant,
): (typeof shiftAttendance.$inferInsert)[] {
  const today = now.toZonedDateTimeISO(NEURON_TIMEZONE).toPlainDate();
  const records: (typeof shiftAttendance.$inferInsert)[] = [];
  let count = 0;

  for (const { id, startAt, endAt, date } of shifts) {
    if (!isBefore(startAt, now)) continue;
    const inProgress = isBefore(now, endAt);

    for (const [position, key] of attending.get(id)!.entries()) {
      // Leave today's first volunteer unrecorded: they can still check in, or
      // show up on the admin dashboard as missing.
      if (date === today.toString() && position === 0) continue;

      const turn = count++ % 14;
      const status = missed.has(attendanceKey(id, key))
        ? AttendanceStatus.absent
        : inProgress
          ? AttendanceStatus.present
          : turn === 4
            ? AttendanceStatus.late
            : turn === 8
              ? AttendanceStatus.absent
              : turn === 12
                ? AttendanceStatus.excused
                : AttendanceStatus.present;
      records.push({
        shiftId: id,
        userId: lookup(userIds, key),
        status,
        checkedInAt:
          status === AttendanceStatus.absent
            ? null
            : startAt.add({ minutes: RECORDED_AFTER[status] }),
      });
    }
  }
  return records;
}

function attendanceKey(shiftId: string, volunteer: VolunteerKey): string {
  return `${shiftId}:${volunteer}`;
}

function readState(read: boolean, createdAt: Temporal.Instant) {
  return { read, readAt: read ? createdAt.add({ minutes: 10 }) : null };
}

function isBefore(a: Temporal.Instant, b: Temporal.Instant): boolean {
  return Temporal.Instant.compare(a, b) < 0;
}

function lookup(map: Map<string, string>, key: string): string {
  const value = map.get(key);
  if (!value) throw new Error(`Seed data refers to unknown "${key}"`);
  return value;
}
