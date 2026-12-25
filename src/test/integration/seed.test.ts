import { NEURON_TIMEZONE } from "@/lib/constants";
import { CoverageStatus } from "@/models/api/coverage";
import { AttendanceStatus } from "@/models/interfaces";
import {
  coverageRequest,
  shift,
  shiftAttendance,
} from "@/server/db/schema/shift";
import { term } from "@/server/db/schema/course";
import { volunteerAvailability } from "@/server/db/schema/user";
import {
  clearDatabase,
  isEmpty,
  seedDatabase,
} from "../../../scripts/seed/seed";
import type { IClassService } from "@/server/services/entity/classService";
import type { ITermService } from "@/server/services/entity/termService";
import { eq } from "drizzle-orm";
import { readdirSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  createTestScope,
  type ITestServiceScope,
} from "../helpers/test-service-scope";

// The real files, so seeding fails if the data names a missing image.
const images = new Map(
  readdirSync("scripts/seed/images").map((file) => [
    file.replace(".webp", ""),
    file,
  ]),
);

describe("development seed", () => {
  let scope: ITestServiceScope;

  beforeEach(async () => {
    scope = createTestScope();
    await clearDatabase(scope.db);
  });

  afterEach(async () => {
    await clearDatabase(scope.db);
    scope.dispose();
  });

  // Classes placed around the current time can collide with weekly ones on a
  // Monday or Saturday morning, and would cross midnight late on a Sunday.
  it.each([
    "2027-01-11T07:30",
    "2027-01-13T14:30",
    "2027-01-16T08:30",
    "2027-01-17T23:50",
  ])("covers every shift state when run at %s", async (time) => {
    const now =
      Temporal.PlainDateTime.from(time).toZonedDateTime(NEURON_TIMEZONE);

    await seedDatabase({
      db: scope.db,
      termService: scope.resolve<ITermService>("termService"),
      classService: scope.resolve<IClassService>("classService"),
      images,
      now,
    });

    expect(await isEmpty(scope.db)).toBe(false);

    const today = await scope.db.query.shift.findMany({
      where: eq(shift.date, now.toPlainDate().toString()),
    });
    const inProgress = today.filter(
      ({ startAt, endAt }) =>
        Temporal.Instant.compare(startAt, now.toInstant()) <= 0 &&
        Temporal.Instant.compare(now.toInstant(), endAt) < 0,
    );
    expect(inProgress).not.toHaveLength(0);

    const requests = await scope.db
      .selectDistinct({
        status: coverageRequest.status,
        canceled: shift.canceled,
      })
      .from(coverageRequest)
      .innerJoin(shift, eq(shift.id, coverageRequest.shiftId));
    expect(requests.map(({ status }) => status).sort()).toEqual(
      [...CoverageStatus.values].sort(),
    );
    for (const { status, canceled } of requests) {
      expect(canceled).toBe(status === CoverageStatus.cancelled);
    }

    const attendance = await scope.db
      .selectDistinct({ status: shiftAttendance.status })
      .from(shiftAttendance);
    expect(attendance.map(({ status }) => status).sort()).toEqual(
      [...AttendanceStatus.values].sort(),
    );

    // Answers for the terms that have started; the next term still asks.
    const answered = await scope.db
      .selectDistinct({ name: term.name })
      .from(volunteerAvailability)
      .innerJoin(term, eq(term.id, volunteerAvailability.termId));
    expect(answered.map(({ name }) => name).sort()).toEqual([
      "Current term",
      "Previous term",
    ]);
  });
});
