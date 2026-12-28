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
import { useDisplayTimeZone } from "@/providers/client-time-zone-provider";
import { useLayoutEffect, useRef, type RefObject } from "react";
import { useScheduleNavigation } from "../schedule-navigation-context";
import { useSchedulePage } from "../schedule-page-context";

function cancelFrame(frameRef: RefObject<number | null>) {
  if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
  frameRef.current = null;
}

/** Scrolls the list to the selected day each time a date is selected. */
export function useScheduleListScroll(dates: readonly Temporal.PlainDate[]) {
  const { selectedDate, dateSelectionId, passiveScrollDate } =
    useScheduleNavigation();
  const { dateRange, isShiftsReady } = useSchedulePage();
  const timeZone = useDisplayTimeZone();
  const rootRef = useRef<HTMLDivElement>(null);
  const lastHandled = useRef<string | null>(null);
  // The month whose content was last scrolled; a new month replaces the list.
  const lastMonth = useRef<string | null>(null);
  const readyRef = useRef(isShiftsReady);
  useLayoutEffect(() => {
    readyRef.current = isShiftsReady;
  }, [isShiftsReady]);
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
      // Input over the loading skeleton must not cancel the first scroll.
      if (!readyRef.current) return;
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
    if (passiveScrollDate === selectedDate.toString()) {
      lastHandled.current = requestKey;
      return;
    }
    // A view change can briefly leave the previous range/data in context.
    const expected = getScheduleDateRange(selectedDate, "month", {
      timeZone,
    });
    if (
      !dateRange.start.equals(expected.start) ||
      !dateRange.end.equals(expected.end)
    )
      return;

    // Within a month, animate from where the user is. A new month (or the
    // first load) replaces the content, so jump before it paints.
    const month = expected.start.toString();
    const isNewContent = lastMonth.current !== month;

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
          behavior: isNewContent ? "instant" : preferredScrollBehavior(),
        });
      }
      lastHandled.current = requestKey;
      lastMonth.current = month;
    };
    if (isNewContent) scrollToDate();
    else frameRef.current = requestAnimationFrame(scrollToDate);
    return () => cancelFrame(frameRef);
  }, [
    requestKey,
    selectedDate,
    passiveScrollDate,
    dates,
    dateRange,
    timeZone,
    isShiftsReady,
  ]);

  return rootRef;
}
