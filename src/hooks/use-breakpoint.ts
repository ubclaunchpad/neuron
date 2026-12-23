"use client";

import { useCallback, useSyncExternalStore } from "react";

const screens = {
  sm: "640px",
  md: "768px",
  lg: "1024px",
  xl: "1280px",
  "2xl": "1536px",
};

/**
 * Checks whether a particular viewport size applies.
 *
 * @param size The size to check, which must either be included in the screens object
 * @param onChange Optional callback to call when the breakpoint changes
 *
 * @returns A boolean indicating whether the viewport size applies.
 */
export function useBreakpoint(
  size: keyof typeof screens | number,
  onChange?: (args: { up: boolean }) => void,
) {
  const query = `(min-width: ${typeof size === "number" ? `${size}px` : screens[size]})`;
  const subscribe = useCallback(
    (notify: () => void) => {
      const media = window.matchMedia(query);
      const handler = (event: MediaQueryListEvent) => {
        notify();
        onChange?.({ up: event.matches });
      };
      media.addEventListener("change", handler);
      return () => media.removeEventListener("change", handler);
    },
    [query, onChange],
  );

  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  );
}
