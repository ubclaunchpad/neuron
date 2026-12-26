import { Temporal } from "@/lib/temporal";

/** Jan–Apr = Spring, May–Aug = Summer, Sep–Dec = Fall */
export function getUpcomingSemester(monthsAhead = 2): string {
  const { month } = Temporal.Now.plainDateISO().add({ months: monthsAhead });
  if (month <= 4) return "Spring";
  if (month <= 8) return "Summer";
  return "Fall";
}
