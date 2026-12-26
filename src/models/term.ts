import type { BlackoutDB, TermDB } from "@/server/db/schema";

export type Holiday = {
  id: string;
  startsOn: string;
  endsOn: string;
};

export type Term = {
  revision: number;
  hasPublishedClasses?: boolean;
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  published: boolean;
  holidays: Holiday[];
};

export function buildTerm(termDB: TermDB & { blackouts?: BlackoutDB[] }): Term {
  return {
    revision: termDB.revision,
    id: termDB.id,
    name: termDB.name,
    startDate: termDB.startDate,
    endDate: termDB.endDate,
    published: termDB.published,
    holidays:
      termDB.blackouts?.map((b) => ({
        id: b.id,
        startsOn: b.startsOn,
        endsOn: b.endsOn,
      })) ?? [],
  } as const;
}

/** Plain code-unit order, as Postgres orders ISO dates and UUIDs. */
function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Among terms that haven't ended, the one the app opens on: the term in
 * progress (the latest to start), else the next to start. Ties break as in
 * TermService.getCurrentTerm, so this agrees with the classes page.
 */
export function nearestOpenTerm<
  T extends Pick<Term, "id" | "startDate" | "endDate">,
>(terms: T[], today: string): T | undefined {
  const byEndThenId = (a: T, b: T) =>
    compare(b.endDate, a.endDate) || compare(a.id, b.id);
  const [inProgress] = terms
    .filter((t) => t.startDate <= today && t.endDate >= today)
    .sort((a, b) => compare(b.startDate, a.startDate) || byEndThenId(a, b));
  if (inProgress) return inProgress;
  const [next] = terms
    .filter((t) => t.startDate > today)
    .sort((a, b) => compare(a.startDate, b.startDate) || byEndThenId(a, b));
  return next;
}
