"use client";

import {
  getScrollParent,
  onUserScroll,
  preferredScrollBehavior,
  scrollToElement,
  stopScroll,
} from "@/lib/dom";
import {
  closestScheduleDay,
  getScheduleDateRange,
} from "@/lib/schedule-navigation";
import type { Temporal } from "@/lib/temporal";
import { useLayoutEffect, useRef, type RefObject } from "react";
import { useScheduleNavigation } from "../schedule-navigation-context";
import { useSchedulePage } from "../schedule-page-context";

function cancelFrame(frameRef: RefObject<number | null>) {
  if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
  frameRef.current = null;
}

/** Scrolls the list to the selected day each time a date is selected. */
export function useScheduleListScroll(dates: readonly Temporal.PlainDate[]) {
  const { selectedDate, dateSelectionId } = useScheduleNavigation();
  const { dateRange, isShiftsReady } = useSchedulePage();
  const rootRef = useRef<HTMLDivElement>(null);
  const lastHandled = useRef<string | null>(null);
  const frameRef = useRef<number | null>(null);
  const requestKey = `${selectedDate.toString()}:${dateSelectionId}`;

  // Any user scroll input abandons the pending/in-flight programmatic scroll.
  useLayoutEffect(() => {
    const scroller = rootRef.current && getScrollParent(rootRef.current);
    if (!scroller) return;
    const stop = () => {
      cancelFrame(frameRef);
      stopScroll(scroller);
    };
    const unsubscribe = onUserScroll(scroller, () => {
      lastHandled.current = requestKey;
      stop();
    });
    return () => {
      unsubscribe();
      stop();
    };
  }, [requestKey]);

  useLayoutEffect(() => {
    if (!isShiftsReady || lastHandled.current === requestKey) return;
    // A view change can briefly leave the previous range/data in context.
    const expected = getScheduleDateRange(selectedDate, "month");
    if (
      !dateRange.start.equals(expected.start) ||
      !dateRange.end.equals(expected.end)
    )
      return;

    const scrollToDate = () => {
      frameRef.current = null;
      const root = rootRef.current;
      const scroller = root && getScrollParent(root);
      if (!root || !scroller) return;
      const targetDate = closestScheduleDay(dates, selectedDate);
      if (!targetDate) {
        scroller.scrollTo({ top: 0, behavior: "instant" });
      } else {
        const target = root.querySelector<HTMLElement>(
          `[data-schedule-date="${targetDate.toString()}"]`,
        );
        if (!target) return;
        scrollToElement(target, {
          scroller,
          behavior:
            lastHandled.current === null
              ? "instant"
              : preferredScrollBehavior(),
        });
      }
      lastHandled.current = requestKey;
    };
    // The first loaded list should already show the selected day when painted.
    // Later date selections animate from the user's current scroll position.
    if (lastHandled.current === null) scrollToDate();
    else frameRef.current = requestAnimationFrame(scrollToDate);
    return () => cancelFrame(frameRef);
  }, [requestKey, selectedDate, dates, dateRange, isShiftsReady]);

  return rootRef;
}
