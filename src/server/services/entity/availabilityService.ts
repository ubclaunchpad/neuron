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
import { and, desc, eq, lt, ne } from "drizzle-orm";
import type { ITermService } from "./termService";
import type { IVolunteerService } from "./volunteerService";

export interface IAvailabilityService {
  getAvailability(
    volunteerUserId: string,
    termId: string,
  ): Promise<TermAvailability>;
  saveAvailability(
    volunteerUserId: string,
    input: SaveAvailabilityInput,
  ): Promise<void>;
  getTermsNeedingAnswer(volunteerUserId: string): Promise<Term[]>;
  getVolunteersForExport(
    input: ExportAvailabilityInput,
  ): Promise<VolunteerWithAvailability[]>;
}

function hasEnded(term: Pick<Term, "endDate">): boolean {
  const today = Temporal.Now.plainDateISO(NEURON_TIMEZONE);
  return Temporal.PlainDate.compare(term.endDate, today) < 0;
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
        .select({
          slots: volunteerAvailability.slots,
          hoursPerWeek: volunteerAvailability.hoursPerWeek,
        })
        .from(volunteerAvailability)
        .where(
          and(
            eq(volunteerAvailability.volunteerUserId, volunteerUserId),
            eq(volunteerAvailability.termId, termId),
          ),
        ),
      this.db
        .select({
          slots: volunteerAvailability.slots,
          hoursPerWeek: volunteerAvailability.hoursPerWeek,
          termName: term.name,
        })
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
    if (hasEnded(term)) {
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
  async getTermsNeedingAnswer(volunteerUserId: string): Promise<Term[]> {
    const [terms, answered] = await Promise.all([
      this.termService.getAllTerms(),
      this.db
        .select({ termId: volunteerAvailability.termId })
        .from(volunteerAvailability)
        .where(eq(volunteerAvailability.volunteerUserId, volunteerUserId)),
    ]);
    const answeredIds = new Set(answered.map(({ termId }) => termId));

    return terms
      .filter(
        (term) =>
          term.published && !answeredIds.has(term.id) && !hasEnded(term),
      )
      .sort((a, b) => Temporal.PlainDate.compare(a.startDate, b.startDate));
  }

  async getVolunteersForExport({
    termId,
    search,
  }: ExportAvailabilityInput): Promise<VolunteerWithAvailability[]> {
    await this.termService.getTerm(termId);

    const [volunteers, answers] = await Promise.all([
      this.volunteerService.getVolunteersForExport(search),
      this.db
        .select({
          volunteerUserId: volunteerAvailability.volunteerUserId,
          slots: volunteerAvailability.slots,
          hoursPerWeek: volunteerAvailability.hoursPerWeek,
        })
        .from(volunteerAvailability)
        .where(eq(volunteerAvailability.termId, termId)),
    ]);
    const byVolunteer = new Map(
      answers.map(({ volunteerUserId, slots, hoursPerWeek }) => [
        volunteerUserId,
        { slots, hoursPerWeek },
      ]),
    );

    return volunteers.map((volunteer) => ({
      ...volunteer,
      availability: byVolunteer.get(volunteer.id) ?? null,
    }));
  }
}
