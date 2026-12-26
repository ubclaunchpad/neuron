import { useEffect, useState } from "react";

/** A timer that is idle until `start`, then counts `seconds` down to zero. */
export function useCooldown(seconds: number) {
  const [remaining, setRemaining] = useState(0);
  const isActive = remaining > 0;

  useEffect(() => {
    if (!isActive) return;
    const interval = setInterval(
      () => setRemaining((current) => current - 1),
      1000,
    );
    return () => clearInterval(interval);
  }, [isActive]);

  const pad = (value: number) => String(value).padStart(2, "0");

  return {
    isActive,
    formatted: `${pad(Math.floor(remaining / 60))}:${pad(remaining % 60)}`,
    start: () => setRemaining(seconds),
  };
}
