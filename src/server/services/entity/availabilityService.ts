import { EMPTY_AVAILABILITY } from "@/constants";
import { NEURON_TIMEZONE } from "@/lib/constants";
import type {
  ExportAvailabilityInput,
  SaveAvailabilityInput,
} from "@/models/api/availability";
import type {
  TermAvailability,
  VolunteerWithAvailability,
} from "@/models/availability";
import type { Term } from "@/models/term";
import { hasAnyAvailability } from "@/utils/availabilityUtils";
import { type Drizzle } from "@/server/db";
import { term, volunteerAvailability } from "@/server/db/schema";
import { NeuronError, NeuronErrorCodes } from "@/server/errors/neuron-error";
import { and, asc, desc, eq, gte, isNull, lt, ne } from "drizzle-orm";
import type { ITermService } from "./termService";
import type { IVolunteerService } from "./volunteerService";

type UnansweredTerm = Pick<Term, "id" | "name" | "startDate" | "endDate">;

const answerFields = {
  slots: volunteerAvailability.slots,
  hoursPerWeek: volunteerAvailability.hoursPerWeek,
};

export interface IAvailabilityService {
  getAvailability(
    volunteerUserId: string,
    termId: string,
  ): Promise<TermAvailability>;
  saveAvailability(
    volunteerUserId: string,
    input: SaveAvailabilityInput,
  ): Promise<void>;
  getTermsNeedingAnswer(volunteerUserId: string): Promise<UnansweredTerm[]>;
  getVolunteersForExport(
    input: ExportAvailabilityInput,
  ): Promise<VolunteerWithAvailability[]>;
}

export class AvailabilityService implements IAvailabilityService {
  private readonly db: Drizzle;
  private readonly termService: ITermService;
  private readonly volunteerService: IVolunteerService;

  constructor({
    db,
    termService,
    volunteerService,
  }: {
    db: Drizzle;
    termService: ITermService;
    volunteerService: IVolunteerService;
  }) {
    this.db = db;
    this.termService = termService;
    this.volunteerService = volunteerService;
  }

  async getAvailability(
    volunteerUserId: string,
    termId: string,
  ): Promise<TermAvailability> {
    // Also hides unpublished terms from volunteers.
    const { startDate } = await this.termService.getTerm(termId);

    const [[answer], [previous]] = await Promise.all([
      this.db
        .select(answerFields)
        .from(volunteerAvailability)
        .where(
          and(
            eq(volunteerAvailability.volunteerUserId, volunteerUserId),
            eq(volunteerAvailability.termId, termId),
          ),
        ),
      this.db
        .select({ ...answerFields, termName: term.name })
        .from(volunteerAvailability)
        .innerJoin(term, eq(term.id, volunteerAvailability.termId))
        .where(
          and(
            eq(volunteerAvailability.volunteerUserId, volunteerUserId),
            // Only offer terms the volunteer can see.
            eq(term.published, true),
            lt(term.startDate, startDate),
            ne(volunteerAvailability.slots, EMPTY_AVAILABILITY),
          ),
        )
        .orderBy(desc(term.startDate), desc(term.id))
        .limit(1),
    ]);

    return { answer: answer ?? null, previous: previous ?? null };
  }

  async saveAvailability(
    volunteerUserId: string,
    { termId, slots, hoursPerWeek }: SaveAvailabilityInput,
  ): Promise<void> {
    // getTerm already hides drafts from volunteers; check here too, so a role
    // that can see drafts still can't answer for one.
    const term = await this.termService.getTerm(termId);
    if (!term.published) {
      throw new NeuronError(
        `${term.name} isn't published yet.`,
        NeuronErrorCodes.NOT_FOUND,
      );
    }
    if (term.endDate < Temporal.Now.plainDateISO(NEURON_TIMEZONE).toString()) {
      throw new NeuronError(
        `${term.name} has ended, so its availability can't be changed.`,
        NeuronErrorCodes.BAD_REQUEST,
      );
    }

    const answer = {
      slots,
      // Hours mean nothing without a slot, so "not volunteering" stores none.
      hoursPerWeek: hasAnyAvailability(slots) ? hoursPerWeek : null,
    };
    await this.db
      .insert(volunteerAvailability)
      .values({ volunteerUserId, termId, ...answer })
      .onConflictDoUpdate({
        target: [
          volunteerAvailability.volunteerUserId,
          volunteerAvailability.termId,
        ],
        set: answer,
      });
  }

  /** Terms still open for an answer, soonest first. */
  async getTermsNeedingAnswer(
    volunteerUserId: string,
  ): Promise<UnansweredTerm[]> {
    const today = Temporal.Now.plainDateISO(NEURON_TIMEZONE).toString();
    return this.db
      .select({
        id: term.id,
        name: term.name,
        startDate: term.startDate,
        endDate: term.endDate,
      })
      .from(term)
      .leftJoin(
        volunteerAvailability,
        and(
          eq(volunteerAvailability.termId, term.id),
          eq(volunteerAvailability.volunteerUserId, volunteerUserId),
        ),
      )
      .where(
        and(
          eq(term.published, true),
          gte(term.endDate, today),
          isNull(volunteerAvailability.termId),
        ),
      )
      .orderBy(asc(term.startDate), desc(term.id));
  }

  async getVolunteersForExport(
    input: ExportAvailabilityInput,
  ): Promise<VolunteerWithAvailability[]> {
    await this.termService.getTerm(input.termId);
    return this.volunteerService.getVolunteersForExport(input);
  }
}
