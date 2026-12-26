import { NEURON_TIMEZONE } from "@/lib/constants";
import { Temporal } from "@/lib/temporal";

/**
 * The semester two months out with its year, such as "Spring 2027".
 * Jan–Apr = Spring, May–Aug = Summer, Sep–Dec = Fall.
 */
export function getUpcomingSemester(
  today: Temporal.PlainDate = Temporal.Now.plainDateISO(NEURON_TIMEZONE),
): string {
  const { month, year } = today.add({ months: 2 });
  const semester = month <= 4 ? "Spring" : month <= 8 ? "Summer" : "Fall";
  return `${semester} ${year}`;
}
