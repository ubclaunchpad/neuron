import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { randomUUID } from "crypto";
import { readFileSync } from "node:fs";
import { inArray, sql } from "drizzle-orm";
import { AVAILABILITY_SLOTS, EMPTY_AVAILABILITY } from "@/constants";
import { MigrationsFolder } from "@/server/db/migration-config";
import {
  term,
  user,
  volunteer,
  volunteerAvailability,
} from "@/server/db/schema";
import { NeuronErrorCodes } from "@/server/errors/neuron-error";
import type { IAvailabilityService } from "@/server/services/entity/availabilityService";
import { setDayRanges } from "@/utils/availabilityUtils";
import {
  createTestScope,
  type ITestServiceScope,
} from "../helpers/test-service-scope";

const availabilityMigration = readFileSync(
  `${MigrationsFolder}/0016_term_availability.sql`,
  "utf8",
)
  .split("--> statement-breakpoint")
  .map((statement) => statement.trim())
  .filter(Boolean);

const mondayMorning = setDayRanges(EMPTY_AVAILABILITY, 0, [
  { start: 18, end: 24 },
]);

describe("AvailabilityService", () => {
  let scope: ITestServiceScope;
  let availabilityService: IAvailabilityService;
  let volunteerId: string;
  const createdUserIds: string[] = [];
  const createdTermIds: string[] = [];

  beforeEach(async () => {
    scope = createTestScope();
    availabilityService = scope.resolve<IAvailabilityService>(
      "availabilityService",
    );
    volunteerId = await seedVolunteer();
    scope.mockSession.setAsVolunteer({ id: volunteerId });
  });

  afterEach(async () => {
    await scope.db.delete(user).where(inArray(user.id, createdUserIds));
    await scope.db.delete(term).where(inArray(term.id, createdTermIds));
    createdUserIds.length = 0;
    createdTermIds.length = 0;
    scope.dispose();
  });

  async function seedVolunteer() {
    const id = randomUUID();
    await scope.db.insert(user).values({
      id,
      name: "Vol",
      lastName: "Unteer",
      email: `availability-${id}@test.com`,
      role: "volunteer",
      status: "active",
      emailVerified: true,
    });
    createdUserIds.push(id);
    await scope.db.insert(volunteer).values({ userId: id });
    return id;
  }

  async function unansweredIds() {
    const terms = await availabilityService.getTermsNeedingAnswer(volunteerId);
    return terms.map(({ id }) => id);
  }

  async function seedTerm(
    name: string,
    startsIn: number,
    endsIn: number,
    published = true,
  ): Promise<string> {
    const today = Temporal.Now.plainDateISO("America/Vancouver");
    const id = randomUUID();
    await scope.db.insert(term).values({
      id,
      name,
      startDate: today.add({ days: startsIn }).toString(),
      endDate: today.add({ days: endsIn }).toString(),
      published,
    });
    createdTermIds.push(id);
    return id;
  }

  it("keeps a separate answer per term and offers the last one with hours", async () => {
    const fall = await seedTerm("Fall", -60, 0);
    const winter = await seedTerm("Winter", 10, 70);
    const spring = await seedTerm("Spring", 80, 140);

    expect(
      await availabilityService.getAvailability(volunteerId, fall),
    ).toEqual({ answer: null, previous: null });

    await availabilityService.saveAvailability(volunteerId, {
      termId: fall,
      slots: mondayMorning,
      hoursPerWeek: 4,
    });
    await availabilityService.saveAvailability(volunteerId, {
      termId: winter,
      slots: EMPTY_AVAILABILITY,
      hoursPerWeek: null,
    });

    // Sitting out winter is an answer, but has no hours to offer for spring.
    const winterAnswer = await availabilityService.getAvailability(
      volunteerId,
      winter,
    );
    expect(winterAnswer.answer).toMatchObject({
      slots: EMPTY_AVAILABILITY,
      hoursPerWeek: null,
    });
    expect(
      await availabilityService.getAvailability(volunteerId, spring),
    ).toEqual({
      answer: null,
      previous: { termName: "Fall", slots: mondayMorning, hoursPerWeek: 4 },
    });

    // Saving again replaces the answer, including clearing the weekly hours.
    await availabilityService.saveAvailability(volunteerId, {
      termId: fall,
      slots: mondayMorning,
      hoursPerWeek: null,
    });
    const { answer } = await availabilityService.getAvailability(
      volunteerId,
      fall,
    );
    expect(answer).toMatchObject({ slots: mondayMorning, hoursPerWeek: null });

    // With hours in two earlier terms, the latest one is offered.
    await availabilityService.saveAvailability(volunteerId, {
      termId: winter,
      slots: mondayMorning,
      hoursPerWeek: 6,
    });
    expect(
      (await availabilityService.getAvailability(volunteerId, spring)).previous,
    ).toEqual({ termName: "Winter", slots: mondayMorning, hoursPerWeek: 6 });
    // Only an earlier term is offered: not the term itself, nor a later one.
    expect(
      (await availabilityService.getAvailability(volunteerId, fall)).previous,
    ).toBeNull();
  });

  it("stores no hours with an empty week and offers only published terms", async () => {
    const draft = await seedTerm("Draft", -60, 0, false);
    const spring = await seedTerm("Spring", 10, 70);

    await availabilityService.saveAvailability(volunteerId, {
      termId: spring,
      slots: EMPTY_AVAILABILITY,
      hoursPerWeek: 200,
    });
    expect(
      (await availabilityService.getAvailability(volunteerId, spring)).answer,
    ).toEqual({ slots: EMPTY_AVAILABILITY, hoursPerWeek: null });

    // An answer kept from before the term was unpublished stays hidden.
    await scope.db.insert(volunteerAvailability).values({
      volunteerUserId: volunteerId,
      termId: draft,
      slots: mondayMorning,
      hoursPerWeek: 4,
    });
    expect(
      (await availabilityService.getAvailability(volunteerId, spring)).previous,
    ).toBeNull();
  });

  it("never shows or counts another volunteer's answers", async () => {
    const fall = await seedTerm("Fall", -60, 0);
    const winter = await seedTerm("Winter", 10, 70);
    const otherId = await seedVolunteer();
    await scope.db.insert(volunteerAvailability).values(
      [fall, winter].map((termId) => ({
        volunteerUserId: otherId,
        termId,
        slots: mondayMorning,
        hoursPerWeek: 9,
      })),
    );

    expect(
      await availabilityService.getAvailability(volunteerId, winter),
    ).toEqual({ answer: null, previous: null });
    expect(await unansweredIds()).toEqual([fall, winter]);

    scope.mockSession.setAsAdmin();
    const rows = await availabilityService.getVolunteersForExport({
      termId: winter,
    });
    expect(rows.find((row) => row.id === volunteerId)?.availability).toBeNull();
    expect(
      rows.find((row) => row.id === otherId)?.availability?.hoursPerWeek,
    ).toBe(9);
  });

  it("asks only for published terms that have not ended or been answered", async () => {
    await seedTerm("Ended", -60, -1);
    await seedTerm("Draft", 10, 70, false);
    const next = await seedTerm("Next", 10, 70);
    const current = await seedTerm("Current", -60, 0);

    expect(await unansweredIds()).toEqual([current, next]);

    await availabilityService.saveAvailability(volunteerId, {
      termId: current,
      slots: EMPTY_AVAILABILITY,
      hoursPerWeek: null,
    });
    expect(await unansweredIds()).toEqual([next]);
  });

  it("rejects answers for ended and unpublished terms", async () => {
    const answer = { slots: mondayMorning, hoursPerWeek: null };
    await expect(
      availabilityService.saveAvailability(volunteerId, {
        ...answer,
        termId: await seedTerm("Ended", -60, -1),
      }),
    ).rejects.toMatchObject({ code: NeuronErrorCodes.BAD_REQUEST });
    await expect(
      availabilityService.saveAvailability(volunteerId, {
        ...answer,
        termId: await seedTerm("Draft", 10, 70, false),
      }),
    ).rejects.toMatchObject({ code: NeuronErrorCodes.NOT_FOUND });

    // Even a caller who can see drafts can't answer for one.
    scope.mockSession.setAsAdmin();
    await expect(
      availabilityService.saveAvailability(volunteerId, {
        ...answer,
        termId: await seedTerm("Admin draft", 10, 70, false),
      }),
    ).rejects.toMatchObject({ code: NeuronErrorCodes.NOT_FOUND });
  });

  it("exports the chosen term's answer, or none", async () => {
    const fall = await seedTerm("Fall", -60, 0);
    const winter = await seedTerm("Winter", 10, 70);
    await availabilityService.saveAvailability(volunteerId, {
      termId: fall,
      slots: mondayMorning,
      hoursPerWeek: 4,
    });
    scope.mockSession.setAsAdmin();

    const exported = async (termId: string) =>
      (await availabilityService.getVolunteersForExport({ termId })).find(
        ({ id }) => id === volunteerId,
      )?.availability;
    expect(await exported(fall)).toMatchObject({
      slots: mondayMorning,
      hoursPerWeek: 4,
    });
    expect(await exported(winter)).toBeNull();
  });

  describe("migration 0016", () => {
    type OldTerm = {
      name: string;
      startsIn: number;
      endsIn: number;
      published?: boolean;
    };
    type OldVolunteer = { slots: string; hours: number | null };

    /** Runs the migration on the old columns, in a transaction it rolls
     * back, and returns each volunteer's backfilled term and hours. */
    async function migrate(terms: OldTerm[], volunteers: OldVolunteer[]) {
      const rollback = new Error("ROLLBACK_TEST_TX");
      let rows: { volunteer: number; term: string; hours: number | null }[] =
        [];
      try {
        await scope.db.transaction(async (tx) => {
          // Back to the shape before 0016. Terms go too: the migration picks
          // among every term.
          await tx.execute(sql`DROP TABLE "volunteer_availability"`);
          await tx.execute(
            sql.raw(
              `ALTER TABLE "volunteer" ADD COLUMN "availability" bit(${AVAILABILITY_SLOTS}) DEFAULT B'${EMPTY_AVAILABILITY}' NOT NULL, ADD COLUMN "preferred_time_commitment_hours" integer`,
            ),
          );
          await tx.execute(sql`DELETE FROM "term"`);

          const today = Temporal.Now.plainDateISO("America/Vancouver");
          const termNames = new Map<string, string>();
          for (const { name, startsIn, endsIn, published = true } of terms) {
            const id = randomUUID();
            termNames.set(id, name);
            await tx.insert(term).values({
              id,
              name,
              startDate: today.add({ days: startsIn }).toString(),
              endDate: today.add({ days: endsIn }).toString(),
              published,
            });
          }
          const userIds: string[] = [];
          for (const { slots, hours } of volunteers) {
            const id = randomUUID();
            userIds.push(id);
            await tx.insert(user).values({
              id,
              name: "Old",
              lastName: "Volunteer",
              email: `migration-${id}@test.com`,
              role: "volunteer",
              status: "active",
              emailVerified: true,
            });
            await tx.execute(
              sql`INSERT INTO "volunteer" ("user_id", "availability", "preferred_time_commitment_hours") VALUES (${id}, ${slots}::bit(${sql.raw(String(AVAILABILITY_SLOTS))}), ${hours})`,
            );
          }

          for (const statement of availabilityMigration) {
            await tx.execute(sql.raw(statement));
          }

          rows = (
            await tx
              .select()
              .from(volunteerAvailability)
              .where(inArray(volunteerAvailability.volunteerUserId, userIds))
          )
            .map((row) => ({
              volunteer: userIds.indexOf(row.volunteerUserId),
              term: termNames.get(row.termId)!,
              hours: row.hoursPerWeek,
            }))
            .sort((a, b) => a.volunteer - b.volunteer);
          throw rollback;
        });
      } catch (error) {
        if (error !== rollback) throw error;
      }
      return rows;
    }

    it("keeps real hours, treats 0, blank and negative as no limit, and skips empty weeks", async () => {
      const rows = await migrate(
        [{ name: "Fall", startsIn: -30, endsIn: 60 }],
        [
          { slots: mondayMorning, hours: 6 },
          { slots: mondayMorning, hours: 0 },
          { slots: mondayMorning, hours: null },
          { slots: mondayMorning, hours: -2 },
          { slots: EMPTY_AVAILABILITY, hours: 10 },
        ],
      );
      expect(rows).toEqual([
        { volunteer: 0, term: "Fall", hours: 6 },
        { volunteer: 1, term: "Fall", hours: null },
        { volunteer: 2, term: "Fall", hours: null },
        { volunteer: 3, term: "Fall", hours: null },
      ]);
    });

    it("uses the latest published term that has started, so the next one still asks", async () => {
      const targetOf = async (terms: OldTerm[]) =>
        (await migrate(terms, [{ slots: mondayMorning, hours: 6 }]))[0]?.term;

      // In a term: that term, even with a later draft or a next term.
      expect(
        await targetOf([
          { name: "Summer", startsIn: -150, endsIn: -90 },
          { name: "Fall", startsIn: -30, endsIn: 60 },
          { name: "Draft", startsIn: -10, endsIn: 60, published: false },
          { name: "Winter", startsIn: 70, endsIn: 130 },
        ]),
      ).toBe("Fall");
      // A long term still running beats a short one that started later and
      // has ended.
      expect(
        await targetOf([
          { name: "Year", startsIn: -200, endsIn: 100 },
          { name: "Intensive", startsIn: -60, endsIn: -10 },
          { name: "Winter", startsIn: 10, endsIn: 70 },
        ]),
      ).toBe("Year");
      // Between terms: the one that ended, not the next.
      expect(
        await targetOf([
          { name: "Summer", startsIn: -150, endsIn: -90 },
          { name: "Fall", startsIn: -80, endsIn: -10 },
          { name: "Winter", startsIn: 10, endsIn: 70 },
        ]),
      ).toBe("Fall");
      // Before any term has started: the next one.
      expect(
        await targetOf([
          { name: "Spring", startsIn: 80, endsIn: 140 },
          { name: "Winter", startsIn: 10, endsIn: 70 },
        ]),
      ).toBe("Winter");
      // Only drafts: still kept, in the draft that has started.
      expect(
        await targetOf([
          { name: "Draft A", startsIn: -40, endsIn: 20, published: false },
          { name: "Draft B", startsIn: 30, endsIn: 90, published: false },
        ]),
      ).toBe("Draft A");
    });

    it("refuses to drop saved hours when there is no term to keep them in", async () => {
      await expect(
        migrate([], [{ slots: mondayMorning, hours: 6 }]),
      ).rejects.toSatisfy((error: unknown) => {
        const { message, cause } = error as Error & { cause?: Error };
        return `${message} ${cause?.message}`.includes("no term to keep it in");
      });
    });

    it("runs with no saved hours and no terms", async () => {
      expect(
        await migrate([], [{ slots: EMPTY_AVAILABILITY, hours: null }]),
      ).toEqual([]);
    });
  });
});
