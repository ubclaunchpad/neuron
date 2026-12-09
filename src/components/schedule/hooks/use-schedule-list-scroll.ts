"use client";

import {
  getOffsetWithin,
  getScrollParent,
  preferredScrollBehavior,
} from "@/lib/dom";
import { closestScheduleDay } from "@/lib/schedule-navigation";
import { Temporal } from "@/lib/temporal";
import { useLayoutEffect, useRef, type RefObject } from "react";
import type { ShiftDateRange } from "../schedule-page-context";

const SCROLL_KEYS = new Set([
  "ArrowUp",
  "ArrowDown",
  "PageUp",
  "PageDown",
  "Home",
  "End",
  " ",
]);

function cancelFrame(frameRef: RefObject<number | null>) {
  if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
  frameRef.current = null;
}

export function useScheduleListScroll({
  selectedDate,
  selectionId,
  dates,
  dateRange,
  isReady,
}: {
  selectedDate: Temporal.PlainDate;
  selectionId: number;
  dates: readonly Temporal.PlainDate[];
  dateRange: ShiftDateRange | null;
  isReady: boolean;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const lastHandled = useRef<string | null>(null);
  const frameRef = useRef<number | null>(null);
  const requestKey = `${selectedDate.toString()}:${selectionId}`;

  // Any user scroll input abandons the pending/in-flight programmatic scroll.
  useLayoutEffect(() => {
    const scroller = rootRef.current && getScrollParent(rootRef.current);
    if (!scroller) return;
    const stopScroll = () => {
      cancelFrame(frameRef);
      scroller.scrollTo({ top: scroller.scrollTop, behavior: "instant" });
    };
    const cancel = () => {
      lastHandled.current = requestKey;
      stopScroll();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (SCROLL_KEYS.has(event.key)) cancel();
    };
    scroller.addEventListener("wheel", cancel, { passive: true });
    scroller.addEventListener("touchstart", cancel, { passive: true });
    scroller.addEventListener("pointerdown", cancel);
    scroller.addEventListener("keydown", onKeyDown);
    return () => {
      scroller.removeEventListener("wheel", cancel);
      scroller.removeEventListener("touchstart", cancel);
      scroller.removeEventListener("pointerdown", cancel);
      scroller.removeEventListener("keydown", onKeyDown);
      stopScroll();
    };
  }, [requestKey]);

  useLayoutEffect(() => {
    if (!isReady || !dateRange || lastHandled.current === requestKey) return;
    const monthStart = selectedDate.with({ day: 1 });
    const timeZone = Temporal.Now.timeZoneId();
    const expectedStart = monthStart.toZonedDateTime(timeZone).toInstant();
    const expectedEnd = monthStart
      .add({ months: 1 })
      .toZonedDateTime(timeZone)
      .toInstant();
    // A view change can briefly leave the previous range/data in context.
    if (
      !dateRange.start.equals(expectedStart) ||
      !dateRange.end.add({ milliseconds: 1 }).equals(expectedEnd)
    )
      return;

    const scrollToDate = () => {
      frameRef.current = null;
      if (lastHandled.current === requestKey) return;
      const root = rootRef.current;
      const scroller = root && getScrollParent(root);
      if (!root || !scroller) return;
      const targetDate = closestScheduleDay(dates, selectedDate);
      if (!targetDate) {
        scroller.scrollTo({ top: 0, behavior: "instant" });
        lastHandled.current = requestKey;
        return;
      }
      const target = root.querySelector<HTMLElement>(
        `[data-schedule-date="${targetDate.toString()}"]`,
      );
      if (!target) return;
      scroller.scrollTo({
        top: scroller.scrollTop + getOffsetWithin(target, scroller) - 16,
        behavior:
          lastHandled.current === null ? "instant" : preferredScrollBehavior(),
      });
      lastHandled.current = requestKey;
    };
    // The first loaded list should already show the selected day when painted.
    // Later date selections animate from the user's current scroll position.
    if (lastHandled.current === null) scrollToDate();
    else frameRef.current = requestAnimationFrame(scrollToDate);
    return () => cancelFrame(frameRef);
  }, [requestKey, selectedDate, dates, dateRange, isReady]);

  return rootRef;
}
