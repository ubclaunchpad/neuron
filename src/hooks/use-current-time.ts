import { Temporal } from "@/lib/temporal";
import { useEffect, useState } from "react";

export function useCurrentTime(intervalMs = 30_000): Temporal.Instant {
  const [now, setNow] = useState(() => Temporal.Now.instant());
  useEffect(() => {
    const id = setInterval(() => setNow(Temporal.Now.instant()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}
