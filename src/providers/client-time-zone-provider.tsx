"use client";

import { Temporal } from "@/lib/temporal";
import { isTimeZone, resolveTimeZone, TIME_ZONE_COOKIE } from "@/lib/time-zone";
import { useAuth } from "@/providers/client-auth-provider";
import type React from "react";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
} from "react";

type TimeZoneContextValue = {
  /** The zone to show times in. */
  timeZone: string;
  /** What `timeZone` is while the user hasn't chosen one. */
  browserTimeZone: string;
};

const TimeZoneContext = createContext<TimeZoneContextValue | undefined>(
  undefined,
);

export function useTimeZones(): TimeZoneContextValue {
  const v = useContext(TimeZoneContext);
  if (!v)
    throw new Error("useTimeZones must be used within <TimeZoneProvider>");
  return v;
}

/**
 * The zone to show times in: the one the user saved, else their browser's.
 * A schedule's wall times belong to its own zone instead, and weekly
 * availability to `NEURON_TIMEZONE`.
 */
export function useDisplayTimeZone(): string {
  return useTimeZones().timeZone;
}

// Nothing announces a zone change, but a laptop that travelled gets refocused.
function subscribe(onChange: () => void) {
  window.addEventListener("focus", onChange);
  document.addEventListener("visibilitychange", onChange);
  return () => {
    window.removeEventListener("focus", onChange);
    document.removeEventListener("visibilitychange", onChange);
  };
}

const getBrowserTimeZone = () => resolveTimeZone(Temporal.Now.timeZoneId());

export default function ClientTimeZoneProvider({
  lastBrowserZone,
  children,
}: {
  /** The browser's zone as of its last visit, which the server rendered with. */
  lastBrowserZone: string;
  children: React.ReactNode;
}) {
  const { user } = useAuth();
  const browserTimeZone = useSyncExternalStore(
    subscribe,
    getBrowserTimeZone,
    () => lastBrowserZone,
  );
  const saved = user?.timeZone;

  useEffect(() => {
    document.cookie = `${TIME_ZONE_COOKIE}=${encodeURIComponent(browserTimeZone)}; path=/; max-age=31536000; samesite=lax`;
  }, [browserTimeZone]);

  const value = useMemo(
    () => ({
      // An older browser may not know a zone the server accepted.
      timeZone: isTimeZone(saved) ? resolveTimeZone(saved) : browserTimeZone,
      browserTimeZone,
    }),
    [saved, browserTimeZone],
  );

  return (
    <TimeZoneContext.Provider value={value}>
      {children}
    </TimeZoneContext.Provider>
  );
}
