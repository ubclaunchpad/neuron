import { NEURON_TIMEZONE } from "@/lib/constants";
import { Temporal } from "@/lib/temporal";

/** Jan–Apr = Spring, May–Aug = Summer, Sep–Dec = Fall */
function semesterForMonth(month: number): string {
  if (month >= 1 && month <= 4) return "Spring";
  if (month <= 8) return "Summer";
  return "Fall";
}

/** The semester two months out with its year, such as "Spring 2027". */
export function getUpcomingSemester(
  today: Temporal.PlainDate = Temporal.Now.plainDateISO(NEURON_TIMEZONE),
): string {
  const future = today.add({ months: 2 });
  return `${semesterForMonth(future.month)} ${future.year}`;
}

export function getCurrentSemester(
  timeZone: string = Intl.DateTimeFormat().resolvedOptions().timeZone,
): string {
  const now = Temporal.Now.zonedDateTimeISO(timeZone);
  return semesterForMonth(now.month);
}
