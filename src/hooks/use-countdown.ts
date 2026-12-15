import { useEffect, useEffectEvent, useState } from "react";

/**
 * @name Time
 * @description Time as minutes and seconds.
 */
type Time = {
  minutes: number;
  seconds: number;
};

/**
 * @name Countdown
 * @description State of the countdown timer.
 */
type Countdown = {
  minutes: number;
  seconds: number;
  formatted: string;
  isActive: boolean;
  isInactive: boolean;
  isRunning: boolean;
  isPaused: boolean;
  start: VoidFunction;
  pause: VoidFunction;
  resume: VoidFunction;
  reset: (time?: Time) => void;
};

function formatDuration(ms: number, fmt: string): string {
  const h = Math.floor(ms / (60 * 60 * 1000));
  const m = Math.floor((ms % (60 * 60 * 1000)) / (60 * 1000));
  const s = Math.floor((ms % (60 * 1000)) / 1000);

  // Replace tokens in the format string
  const tokens: Record<string, string> = {
    hh: String(h).padStart(2, "0"),
    h: String(h),
    mm: String(m).padStart(2, "0"),
    m: String(m),
    ss: String(s).padStart(2, "0"),
    s: String(s),
  };

  // Replace only valid tokens
  return fmt.replace(/\b(hh|h|mm|m|ss|s)\b/g, (t) => tokens[t]!);
}

const calculateInitialTime = ({ minutes, seconds }: Time): number => {
  const initialMinutes = minutes * 60 * 1000;
  const initialSeconds = seconds * 1000;
  const initialTime = initialMinutes + initialSeconds;

  return initialTime;
};

const calculateRemainingMinutes = (remainingTime: number): number =>
  Math.floor(remainingTime / (60 * 1000));

const calculateRemainingSeconds = (remainingTime: number): number =>
  Math.floor((remainingTime / 1000) % 60);

type useCountdownParams = {
  minutes?: number;
  seconds?: number;
  format?: string;
  autoStart?: boolean;
  onCompleted?: VoidFunction;
};

/**
 * @name useCountdown
 * @description React hook countdown timer.
 */
const useCountdown = ({
  minutes = 0,
  seconds = 0,
  format = "mm:ss",
  autoStart = false,
  onCompleted,
}: useCountdownParams = {}): Countdown => {
  const [remainingTimeMs, setRemainingTimeMs] = useState(() =>
    calculateInitialTime({ minutes, seconds }),
  );
  const [status, setStatus] = useState<"inactive" | "running" | "paused">(
    autoStart ? "running" : "inactive",
  );
  const [generation, setGeneration] = useState(0);
  const tick = useEffectEvent(() => {
    const remaining = Math.max(0, remainingTimeMs - 1000);
    setRemainingTimeMs(remaining);
    if (remaining === 0) {
      setStatus("inactive");
      onCompleted?.();
    }
    return remaining === 0;
  });
  useEffect(() => {
    if (status !== "running") return;
    const interval = window.setInterval(() => {
      if (tick()) window.clearInterval(interval);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [status, generation]);

  const isRunning = status === "running";
  const isPaused = status === "paused";
  const isInactive = status === "inactive";
  const isActive = !isInactive;
  const pause = () => {
    if (isRunning) setStatus("paused");
  };
  const start = () => setStatus("running");
  const reset = (time: Time = { minutes, seconds }) => {
    setRemainingTimeMs(calculateInitialTime(time));
    setStatus(autoStart ? "running" : "inactive");
    setGeneration((value) => value + 1);
  };

  const countdown: Countdown = {
    minutes: calculateRemainingMinutes(remainingTimeMs),
    seconds: calculateRemainingSeconds(remainingTimeMs),
    formatted: formatDuration(remainingTimeMs, format),
    isActive,
    isInactive,
    isRunning,
    isPaused,
    start,
    pause,
    resume: start,
    reset,
  };

  return countdown;
};

export default useCountdown;
