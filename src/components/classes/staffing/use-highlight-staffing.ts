import { parseAsBoolean, useQueryState } from "nuqs";

/** URL-backed "highlight staffing" switch shared by the page and the aside. */
export function useHighlightStaffing() {
  const [highlight, setHighlight] = useQueryState(
    "highlight",
    parseAsBoolean.withDefault(false),
  );
  return [
    highlight,
    (next: boolean) => void setHighlight(next || null),
  ] as const;
}
