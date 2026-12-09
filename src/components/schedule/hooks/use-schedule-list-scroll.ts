"use client";

import { closestScheduleDay } from "@/lib/schedule-navigation";
import { Temporal } from "@/lib/temporal";
import { useEffect, useRef } from "react";
import type { ShiftDateRange } from "../schedule-page-context";

function getScrollContainer(element: HTMLElement) {
  for (
    let parent = element.parentElement;
    parent;
    parent = parent.parentElement
  ) {
    if (["auto", "scroll"].includes(getComputedStyle(parent).overflowY))
      return parent;
  }
  return null;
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

  useEffect(() => {
    const root = rootRef.current;
    const scroller = root && getScrollContainer(root);
    if (!scroller) return;
    const stopScroll = () =>
      scroller.scrollTo({ top: scroller.scrollTop, behavior: "instant" });
    const cancel = () => {
      lastHandled.current = requestKey;
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
      stopScroll();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        [
          "ArrowUp",
          "ArrowDown",
          "PageUp",
          "PageDown",
          "Home",
          "End",
          " ",
        ].includes(event.key)
      )
        cancel();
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
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
      stopScroll();
    };
  }, [requestKey]);

  useEffect(() => {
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

    frameRef.current = requestAnimationFrame(() => {
      frameRef.current = null;
      if (lastHandled.current === requestKey) return;
      const root = rootRef.current;
      const scroller = root && getScrollContainer(root);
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
        top:
          scroller.scrollTop +
          target.getBoundingClientRect().top -
          scroller.getBoundingClientRect().top -
          scroller.clientTop -
          16,
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "instant"
          : "smooth",
      });
      lastHandled.current = requestKey;
    });
    return () => {
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
    };
  }, [requestKey, selectedDate, dates, dateRange, isReady]);

  return rootRef;
}
