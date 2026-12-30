import { useSyncExternalStore } from "react";

const noop = () => undefined;
const subscribeNever = () => noop;

/** False while hydrating, for text the server would render differently. */
export function useIsHydrated() {
  return useSyncExternalStore(
    subscribeNever,
    () => true,
    () => false,
  );
}
