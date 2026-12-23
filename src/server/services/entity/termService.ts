import {
  type UpdateTermInput,
  type CreateTermInput,
  type Holiday,
  type UpdatedHoliday,
} from "@/models/api/term";
import { hasPermission } from "@/lib/auth/extensions/permissions";
import { NEURON_TIMEZONE } from "@/lib/constants";
import { buildTerm, type Term } from "@/models/term";
import { type Drizzle, type Transaction } from "@/server/db";
import { blackout, course, term } from "@/server/db/schema/course";
import { shift } from "@/server/db/schema/shift";
import { NeuronError, NeuronErrorCodes } from "@/server/errors/neuron-error";
import type { ICurrentSessionService } from "@/server/services/currentSessionService";
import { and, desc, eq, gte, inArray, lte, type SQL } from "drizzle-orm";

// Matches the term form: a term spans at least two days. Checking here gives
// callers a readable error instead of the chk_term_date_ok violation.
function assertEndAfterStart(startDate: string, endDate: string): void {
  if (
    Temporal.PlainDate.compare(
      Temporal.PlainDate.from(startDate),
      Temporal.PlainDate.from(endDate),
    ) >= 0
  ) {
    throw new NeuronError(
      "A term's end date must be after its start date.",
      NeuronErrorCodes.BAD_REQUEST,
    );
  }
}

export interface ITermService {
  getCurrentTerm(nowDate?: Temporal.PlainDate): Promise<Term | undefined>;
  getAllTerms(): Promise<Term[]>;
  getTerms(ids: string[]): Promise<Term[]>;
  getTerm(id: string, tx?: Transaction): Promise<Term>;
  createTerm(input: CreateTermInput): Promise<string>;
  updateTerm(input: UpdateTermInput): Promise<string>;
  deleteTerm(id: string): Promise<void>;
  publishTerm(id: string): Promise<void>;
  unpublishTerm(id: string): Promise<void>;
}

export class TermService implements ITermService {
  private readonly db: Drizzle;
  private readonly currentSessionService: ICurrentSessionService;

  constructor({
    db,
    currentSessionService,
  }: {
    db: Drizzle;
    currentSessionService: ICurrentSessionService;
  }) {
    this.db = db;
    this.currentSessionService = currentSessionService;
  }

  private canSeeUnpublished(): boolean {
    const user = this.currentSessionService.getUser();
    if (!user) return false;
    return hasPermission({
      user,
      permission: { terms: ["view-unpublished"] },
    });
  }

  private publishedFilter(): SQL<unknown> | undefined {
    if (this.canSeeUnpublished()) return undefined;
    return eq(term.published, true);
  }

  async getCurrentTerm(
    nowDate: Temporal.PlainDate = Temporal.Now.plainDateISO(NEURON_TIMEZONE),
  ): Promise<Term | undefined> {
    const targetDate = nowDate.toString();
    const publishedCondition = this.publishedFilter();

    // Active term if one contains today
    const active = await this.db.query.term.findFirst({
      where: and(
        lte(term.startDate, targetDate),
        gte(term.endDate, targetDate),
        publishedCondition,
      ),
      with: { blackouts: true },
      orderBy: [desc(term.startDate)],
    });
    if (active) return buildTerm(active);

    // Most recent past term
    const past = await this.db.query.term.findFirst({
      where: and(lte(term.endDate, targetDate), publishedCondition),
      orderBy: [desc(term.endDate)],
    });
    if (past) return buildTerm(past);

    const future = await this.db.query.term.findFirst({
      where: publishedCondition,
      with: { blackouts: true },
      orderBy: [term.startDate],
    });

    // Finally, the nearest future term
    return future ? buildTerm(future) : undefined;
  }

  async getAllTerms(): Promise<Term[]> {
    const terms = await this.db.query.term.findMany({
      where: this.publishedFilter(),
      with: { blackouts: true },
      orderBy: [desc(term.startDate), desc(term.id)],
    });
    return terms.map((d) => buildTerm(d));
  }

  async getTerms(ids: string[]): Promise<Term[]> {
    if (ids.length === 0) return [];

    const data = await this.db
      .select()
      .from(term)
      .where(and(inArray(term.id, ids), this.publishedFilter()));

    if (data.length !== ids.length) {
      const firstMissing = ids.find((id) => !data.some((d) => d.id === id));
      throw new NeuronError(
        `Could not find Term with id ${firstMissing}`,
        NeuronErrorCodes.NOT_FOUND,
      );
    }

    return data.map((d) => buildTerm(d));
  }

  async getTerm(id: string, tx?: Transaction): Promise<Term> {
    const termData = await (tx ?? this.db).query.term.findFirst({
      where: and(eq(term.id, id), this.publishedFilter()),
      with: { blackouts: true },
    });

    if (!termData)
      throw new NeuronError(
        `Could not find Term with id ${id}`,
        NeuronErrorCodes.NOT_FOUND,
      );

    return buildTerm(termData);
  }

  async createTerm(input: CreateTermInput): Promise<string> {
    const { holidays, ...termData } = input;
    assertEndAfterStart(termData.startDate, termData.endDate);

    return await this.db.transaction(async (tx) => {
      const [createdTerm] = await tx
        .insert(term)
        .values(termData)
        .returning({ id: term.id });

      if (!createdTerm)
        throw new NeuronError(
          "Failed to create term",
          NeuronErrorCodes.INTERNAL_SERVER_ERROR,
        );

      const termId = createdTerm.id;

      if (holidays.length > 0) {
        await this.insertHolidays(tx, termId, holidays);
      }

      return termId;
    });
  }

  async updateTerm(input: UpdateTermInput): Promise<string> {
    const { addedHolidays, updatedHolidays, deletedHolidays, id, ...termData } =
      input;

    return await this.db.transaction(async (tx) => {
      const [stored] = await tx
        .select()
        .from(term)
        .where(eq(term.id, id))
        .for("update");
      if (!stored) {
        throw new NeuronError(
          `Could not find Term with id ${id}`,
          NeuronErrorCodes.NOT_FOUND,
        );
      }

      const start = termData.startDate ?? stored.startDate;
      const end = termData.endDate ?? stored.endDate;
      if (termData.startDate !== undefined || termData.endDate !== undefined) {
        assertEndAfterStart(start, end);
      }

      const ids = [...updatedHolidays.map((h) => h.id), ...deletedHolidays];
      const holidays = ids.length
        ? await tx.select().from(blackout).where(eq(blackout.termId, id))
        : [];
      const byId = new Map(holidays.map((h) => [h.id, h]));
      if (new Set(ids).size !== ids.length || ids.some((id) => !byId.has(id))) {
        throw new NeuronError(
          "Each holiday must belong to this term and appear only once.",
          NeuronErrorCodes.BAD_REQUEST,
        );
      }

      // Forms may submit unchanged dates and partial or empty holiday patches.
      const changes = updatedHolidays.filter((h) => {
        const original = byId.get(h.id)!;
        return (
          (h.startsOn !== undefined && h.startsOn !== original.startsOn) ||
          (h.endsOn !== undefined && h.endsOn !== original.endsOn)
        );
      });
      if (
        start !== stored.startDate ||
        end !== stored.endDate ||
        addedHolidays.length ||
        changes.length ||
        deletedHolidays.length
      ) {
        await this.assertCalendarEditable(tx, id);
      }

      if (Object.values(termData).some((value) => value !== undefined)) {
        await tx.update(term).set(termData).where(eq(term.id, id));
      }

      if (addedHolidays.length > 0) {
        await this.insertHolidays(tx, id, addedHolidays);
      }

      if (changes.length > 0) {
        await this.updateHolidays(tx, id, changes);
      }

      if (deletedHolidays.length > 0) {
        const affected = await tx
          .delete(blackout)
          .where(
            and(eq(blackout.termId, id), inArray(blackout.id, deletedHolidays)),
          )
          .returning();

        if (affected.length != deletedHolidays.length)
          throw new NeuronError(
            "Failed to update term",
            NeuronErrorCodes.INTERNAL_SERVER_ERROR,
          );
      }

      return id;
    });
  }

  private async assertCalendarEditable(tx: Transaction, termId: string) {
    // The term lock blocks new courses via their FK. Lock existing courses
    // before changing either dates or holidays: publication holds its course
    // through shift generation and the published flag update.
    const courses = await tx
      .select({ id: course.id, published: course.published })
      .from(course)
      .where(eq(course.termId, termId))
      .orderBy(course.id)
      .for("update");
    if (!courses.length) return;

    // A separate statement sees shifts committed while waiting for the locks.
    if (
      courses.some((c) => c.published) ||
      (await tx.query.shift.findFirst({
        columns: { id: true },
        where: inArray(
          shift.courseId,
          courses.map((c) => c.id),
        ),
      }))
    ) {
      throw new NeuronError(
        "Term dates and holidays cannot change once a class is published or shifts exist.",
        NeuronErrorCodes.BAD_REQUEST,
      );
    }
  }

  async publishTerm(id: string): Promise<void> {
    const updated = await this.db
      .update(term)
      .set({ published: true })
      .where(eq(term.id, id))
      .returning({ id: term.id });

    if (updated.length === 0)
      throw new NeuronError(
        `Could not find Term with id ${id}`,
        NeuronErrorCodes.NOT_FOUND,
      );
  }

  async unpublishTerm(id: string): Promise<void> {
    const updated = await this.db
      .update(term)
      .set({ published: false })
      .where(eq(term.id, id))
      .returning({ id: term.id });

    if (updated.length === 0)
      throw new NeuronError(
        `Could not find Term with id ${id}`,
        NeuronErrorCodes.NOT_FOUND,
      );
  }

  async deleteTerm(id: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [existing] = await tx
        .select({ id: term.id })
        .from(term)
        .where(eq(term.id, id))
        .for("update");
      if (!existing) {
        throw new NeuronError(
          `Could not find Term with id ${id}`,
          NeuronErrorCodes.NOT_FOUND,
        );
      }

      await tx.delete(term).where(eq(term.id, id));
    });
  }

  private async insertHolidays(
    tx: Transaction,
    termId: string,
    holidays: Holiday[],
  ) {
    await tx.insert(blackout).values(
      holidays.map((h) => ({
        termId,
        startsOn: h.startsOn,
        endsOn: h.endsOn,
      })),
    );
  }

  private async updateHolidays(
    tx: Transaction,
    termId: string,
    holidays: UpdatedHoliday[],
  ) {
    for (const { id, ...holidayData } of holidays) {
      const updated = await tx
        .update(blackout)
        .set(holidayData)
        .where(and(eq(blackout.termId, termId), eq(blackout.id, id)))
        .returning();

      if (updated.length === 0)
        throw new NeuronError(
          `Failed to update term`,
          NeuronErrorCodes.INTERNAL_SERVER_ERROR,
        );
    }
  }
}
