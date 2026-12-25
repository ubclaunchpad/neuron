import { NeuronError, NeuronErrorCodes } from "@/server/errors/neuron-error";
import type { Holiday } from "@/models/api/term";

export function invalid(message: string): never {
  throw new NeuronError(message, NeuronErrorCodes.BAD_REQUEST);
}

export function assertOwned(
  ids: string[],
  owned: ReadonlyMap<string, unknown>,
  label: string,
) {
  if (new Set(ids).size !== ids.length || ids.some((id) => !owned.has(id))) {
    invalid(`Unknown or repeated ${label}. Reload the editor and try again.`);
  }
}

export function assertHolidays(holidays: Holiday[]) {
  const seen = new Set<string>();
  for (const { startsOn, endsOn } of holidays) {
    if (startsOn > endsOn) invalid("A holiday cannot end before it starts.");
    const range = startsOn + "/" + endsOn;
    if (seen.has(range)) invalid("Remove duplicate holiday ranges.");
    seen.add(range);
  }
}

export type TermDates = { startDate: string; endDate: string };

export function assertValidDateRange(
  start: string | null | undefined,
  end: string | null | undefined,
  term: TermDates,
) {
  if ((start ?? term.startDate) > (end ?? term.endDate)) {
    invalid("A schedule's end date can't be before its start date.");
  }
}
