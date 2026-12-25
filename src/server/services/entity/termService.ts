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
import { blackout, term } from "@/server/db/schema/course";
import { NeuronError, NeuronErrorCodes } from "@/server/errors/neuron-error";
import type { ICurrentSessionService } from "@/server/services/currentSessionService";
import {
  and,
  asc,
  desc,
  eq,
  gt,
  gte,
  inArray,
  lt,
  lte,
  type SQL,
} from "drizzle-orm";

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
  getCurrentTerm(nowDate?: Temporal.PlainDate): Promise<Term | null>;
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
  ): Promise<Term | null> {
    const targetDate = nowDate.toString();
    const publishedCondition = this.publishedFilter();

    // The term in progress, else the next to start, else the last to end:
    // people are planning ahead, so an upcoming term beats a finished one.
    // Ties break as in migration 0015, which backfilled into this term.
    const active = await this.db.query.term.findFirst({
      where: and(
        lte(term.startDate, targetDate),
        gte(term.endDate, targetDate),
        publishedCondition,
      ),
      with: { blackouts: true },
      orderBy: [desc(term.startDate), desc(term.endDate), asc(term.id)],
    });
    if (active) return buildTerm(active);

    const future = await this.db.query.term.findFirst({
      where: and(gt(term.startDate, targetDate), publishedCondition),
      with: { blackouts: true },
      orderBy: [asc(term.startDate), desc(term.endDate), asc(term.id)],
    });
    if (future) return buildTerm(future);

    const past = await this.db.query.term.findFirst({
      where: and(lt(term.endDate, targetDate), publishedCondition),
      with: { blackouts: true },
      orderBy: [desc(term.endDate), asc(term.id)],
    });
    // null, not undefined: React Query treats an undefined result as an error.
    return past ? buildTerm(past) : null;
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
      if (termData.startDate !== undefined || termData.endDate !== undefined) {
        const [stored] = await tx
          .select({ startDate: term.startDate, endDate: term.endDate })
          .from(term)
          .where(eq(term.id, id));
        if (stored) {
          assertEndAfterStart(
            termData.startDate ?? stored.startDate,
            termData.endDate ?? stored.endDate,
          );
        }
      }

      const [updatedTerm] = await tx
        .update(term)
        .set(termData)
        .where(eq(term.id, id))
        .returning();

      if (!updatedTerm)
        throw new NeuronError(
          "Failed to update term",
          NeuronErrorCodes.INTERNAL_SERVER_ERROR,
        );

      if (addedHolidays.length > 0) {
        await this.insertHolidays(tx, id, addedHolidays);
      }

      if (updatedHolidays.length > 0) {
        await this.updateHolidays(tx, id, updatedHolidays);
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
