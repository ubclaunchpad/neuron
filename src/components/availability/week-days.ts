/** Days in the order the app's calendar shows them, indexed as availability
 * stores them (Mon = 0 .. Sun = 6). */
export const WEEK_DAYS = [
  { day: 6, name: "Sunday" },
  { day: 0, name: "Monday" },
  { day: 1, name: "Tuesday" },
  { day: 2, name: "Wednesday" },
  { day: 3, name: "Thursday" },
  { day: 4, name: "Friday" },
  { day: 5, name: "Saturday" },
] as const;
