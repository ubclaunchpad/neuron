import {
  type UpdateTermInput,
  type CreateTermInput,
  type Holiday,
} from "@/models/api/term";
import { hasPermission } from "@/lib/auth/extensions/permissions";
import { NEURON_TIMEZONE } from "@/lib/constants";
import { buildTerm, type Term } from "@/models/term";
import { type Drizzle, type Transaction } from "@/server/db";
import {
  assertHolidays,
  assertOwned,
  assertValidDateRange,
  invalid,
  emptyImpact,
  assertReviewed,
  lockUpcomingShifts,
  reviewChanges,
  type UpcomingShift,
} from "./scheduleChanges";
import type { ShiftImpact } from "@/models/api/schedule";
import { groupBy } from "@/utils/arrayUtils";
import type { IShiftService } from "./shiftService";
import { shift, schedule } from "@/server/db/schema";
import { blackout, term, course } from "@/server/db/schema/course";
import { NeuronError, NeuronErrorCodes } from "@/server/errors/neuron-error";
import type { ICurrentSessionService } from "@/server/services/currentSessionService";
import {
  and,
  asc,
  between,
  desc,
  eq,
  gt,
  gte,
  inArray,
  lt,
  not,
  or,
  sql,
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
  getTerm(id: string, tx?: Transaction): Promise<Term>;
  createTerm(input: CreateTermInput): Promise<string>;
  previewTerm(input: UpdateTermInput): Promise<ShiftImpact>;
  updateTerm(input: UpdateTermInput): Promise<string>;
  deleteTerm(id: string): Promise<void>;
  publishTerm(id: string): Promise<void>;
  unpublishTerm(id: string): Promise<void>;
}

export class TermService implements ITermService {
  private readonly shiftService: IShiftService;
  private readonly db: Drizzle;
  private readonly currentSessionService: ICurrentSessionService;

  constructor({
    db,
    currentSessionService,
    shiftService,
  }: {
    db: Drizzle;
    shiftService: IShiftService;
    currentSessionService: ICurrentSessionService;
  }) {
    this.db = db;
    this.shiftService = shiftService;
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
    // Ties break the same way every time.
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

  async getTerm(id: string, tx?: Transaction): Promise<Term> {
    const termData = await (tx ?? this.db).query.term.findFirst({
      where: and(eq(term.id, id), this.publishedFilter()),
      with: {
        blackouts: true,
        courses: {
          columns: { id: true },
          where: eq(course.published, true),
          limit: 1,
        },
      },
    });

    if (!termData)
      throw new NeuronError(
        `Could not find Term with id ${id}`,
        NeuronErrorCodes.NOT_FOUND,
      );

    return {
      ...buildTerm(termData),
      hasPublishedClasses: termData.courses.length > 0,
    };
  }

  async createTerm(input: CreateTermInput): Promise<string> {
    const { holidays, ...termData } = input;
    assertEndAfterStart(termData.startDate, termData.endDate);
    assertHolidays(holidays);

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
    await this.saveTerm(input, false);
    return input.id;
  }

  previewTerm(input: UpdateTermInput) {
    return this.saveTerm(input, true);
  }

  private async saveTerm(input: UpdateTermInput, preview: boolean) {
    const {
      addedHolidays,
      updatedHolidays,
      deletedHolidays,
      id,
      revision,
      reviewed,
      ...termData
    } = input;
    return this.db.transaction(async (tx) => {
      const [stored] = await tx
        .select()
        .from(term)
        .where(eq(term.id, id))
        .for("update");
      if (!stored) invalid("Term does not exist.");
      if (revision !== undefined && revision !== stored.revision)
        invalid("This term changed. Reload the editor before saving.");
      const startDate = termData.startDate ?? stored.startDate;
      const endDate = termData.endDate ?? stored.endDate;
      const datesChanged =
        startDate !== stored.startDate || endDate !== stored.endDate;
      if (datesChanged) {
        assertEndAfterStart(startDate, endDate);
        const slots = await tx
          .select({
            start: schedule.effectiveStart,
            end: schedule.effectiveEnd,
          })
          .from(schedule)
          .innerJoin(course, eq(schedule.courseId, course.id))
          .where(eq(course.termId, id));
        for (const slot of slots)
          assertValidDateRange(slot.start, slot.end, { startDate, endDate });
        if (
          await tx.query.course.findFirst({
            where: and(eq(course.termId, id), eq(course.published, true)),
          })
        ) {
          invalid(
            "Term dates are fixed once a class is published. To change when a class runs, cancel its remaining shifts and add a new schedule.",
          );
        }
      }
      const impact = emptyImpact(stored.published);
      const saved = await tx
        .select()
        .from(blackout)
        .where(eq(blackout.termId, id));
      const ranges = new Map(saved.map((h) => [h.id, h]));
      assertOwned(
        [...updatedHolidays.map((h) => h.id), ...deletedHolidays],
        ranges,
        "term holiday",
      );
      for (const key of deletedHolidays) ranges.delete(key);
      const edits = [];
      for (const update of updatedHolidays) {
        const old = ranges.get(update.id)!;
        const startsOn = update.startsOn ?? old.startsOn;
        const endsOn = update.endsOn ?? old.endsOn;
        if (startsOn === old.startsOn && endsOn === old.endsOn) continue;
        edits.push({ id: update.id, startsOn, endsOn });
        ranges.set(update.id, { ...old, startsOn, endsOn });
      }
      assertHolidays([...ranges.values(), ...addedHolidays]);
      const exclusions = [...addedHolidays, ...edits];
      let cancelled: UpcomingShift[] = [];
      if (exclusions.length) {
        const published = tx
          .select({ id: course.id })
          .from(course)
          .where(and(eq(course.termId, id), eq(course.published, true)));
        cancelled = await lockUpcomingShifts(
          tx,
          and(
            inArray(shift.courseId, published),
            or(
              ...exclusions.map((h) =>
                between(shift.date, h.startsOn, h.endsOn),
              ),
            ),
          ),
        );
        const classes = groupBy(cancelled, (row) => row.classId);
        await reviewChanges(
          tx,
          impact,
          [...classes.values()]
            .map((shifts) => ({
              kind: "cancel" as const,
              label: shifts[0]!.className,
              shifts,
            }))
            .sort((a, b) => a.label.localeCompare(b.label)),
        );
      }
      if (preview) return impact;
      assertReviewed(impact, reviewed);
      for (const { id: shiftId } of cancelled)
        await this.shiftService.cancelShift(
          { shiftId, cancelReason: "This class is not held on this date." },
          tx,
        );
      if (
        datesChanged ||
        termData.name !== stored.name ||
        (termData.published && !stored.published) ||
        exclusions.length ||
        deletedHolidays.length
      ) {
        await tx
          .update(term)
          .set({ ...termData, revision: stored.revision + 1 })
          .where(eq(term.id, id));
      }
      if (addedHolidays.length)
        await this.insertHolidays(tx, id, addedHolidays);
      for (const { id: holidayId, ...dates } of edits)
        await tx.update(blackout).set(dates).where(eq(blackout.id, holidayId));
      if (deletedHolidays.length)
        await tx.delete(blackout).where(inArray(blackout.id, deletedHolidays));
      return impact;
    });
  }

  publishTerm(id: string) {
    return this.setPublished(id, true);
  }

  unpublishTerm(id: string) {
    return this.setPublished(id, false);
  }

  private async setPublished(id: string, published: boolean) {
    const [updated] = await this.db
      .update(term)
      .set({ published, revision: sql`${term.revision}+1` })
      .where(eq(term.id, id))
      .returning({ id: term.id });

    if (!updated)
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

      const classes = await tx
        .select({ id: course.id, published: course.published })
        .from(course)
        .where(eq(course.termId, id))
        .orderBy(course.id)
        .for("update");
      if (classes.some((c) => c.published))
        invalid(
          "This term contains published classes. Unpublish the term to hide it while keeping its history.",
        );
      const ids = classes.map((c) => c.id);
      const slots = await tx
        .select({ id: schedule.id })
        .from(schedule)
        .where(inArray(schedule.courseId, ids))
        .orderBy(schedule.id)
        .for("update");
      if (
        await tx.query.shift.findFirst({
          where: or(
            inArray(shift.courseId, ids),
            inArray(
              shift.scheduleId,
              slots.map((s) => s.id),
            ),
          ),
        })
      )
        invalid(
          "A draft in this term has shifts. Review its history before deleting it.",
        );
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
}
