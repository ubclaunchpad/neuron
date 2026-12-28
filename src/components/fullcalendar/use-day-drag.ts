"use client";

import {
  createSnap,
  createWheelAxis,
  createWheelMomentum,
  getTouchAxis,
  getTouchSpeed,
  getTouchTarget,
  getWheelTarget,
  TOUCH_AXIS_LOCK_PX,
} from "@/lib/day-drag";
import { useEffect, useEffectEvent, type RefObject } from "react";
import { flushSync } from "react-dom";

/** Close enough to a day to show its dates while the last pixels ease out. */
const LANDING_PX = 16;
/** Trackpads report continuously, so a pause this long ends the gesture. */
const WHEEL_IDLE_MS = 90;
const TOUCH_SPEED_WINDOW_MS = 80;

/** Whether a click follows a link to another page in this tab. */
function isLeavingPage(event: MouseEvent) {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey)
    return false;
  const link =
    event.target instanceof Element ? event.target.closest("a[href]") : null;
  if (!(link instanceof HTMLAnchorElement)) return false;
  if (link.target && link.target !== "_self") return false;
  if (link.hasAttribute("download")) return false;
  return link.pathname !== window.location.pathname;
}

/**
 * Lets touch and trackpad drag a time grid's days sideways, then snaps to a
 * day. Moving sets --calendar-drag. `onShift` runs once the days settle,
 * or when the drag runs past the spare days rendered on that side.
 */
export function useDayDrag(
  ref: RefObject<HTMLElement | null>,
  {
    enabled,
    visibleDays,
    onShift,
    onMove,
  }: {
    enabled: boolean;
    visibleDays: number;
    onShift: (days: number) => void;
    onMove?: (container: HTMLElement) => void;
  },
) {
  const handleShift = useEffectEvent(onShift);
  const handleMove = useEffectEvent((container: HTMLElement) =>
    onMove?.(container),
  );

  useEffect(() => {
    const element = ref.current;
    if (!element || !enabled) return;

    // `position` is the distance dragged since the days last settled, and
    // `shifted` is how many of those days the calendar already shows.
    let position = 0;
    let shifted = 0;
    // Zero until measured; input before then is ignored.
    let dayWidth = 0;
    let snap: { frame: number; target: number } | null = null;

    const shiftTo = (days: number) => {
      const change = days - shifted;
      shifted = days;
      // Render the new dates before the offset changes, so both land in one
      // paint and the days do not appear to jump.
      if (change) flushSync(() => handleShift(change));
    };
    const applyOffset = () => {
      handleMove(element);
      element.style.setProperty(
        "--calendar-drag",
        `${shifted * dayWidth - position}px`,
      );
    };
    const moveTo = (next: number) => {
      position = next;
      const beyond = position / dayWidth - shifted;
      if (Math.abs(beyond) >= visibleDays)
        shiftTo(shifted + Math.trunc(beyond));
      applyOffset();
    };
    const holdSnap = () => {
      if (snap) cancelAnimationFrame(snap.frame);
      snap = null;
    };
    const reset = () => {
      holdSnap();
      element.style.removeProperty("--calendar-drag");
      position = 0;
      shifted = 0;
    };
    const settle = (target: number) => {
      shiftTo(target);
      reset();
    };
    /** Snaps to a day, continuing at `speed` in pixels per millisecond. */
    const snapTo = (target: number, speed: number) => {
      holdSnap();
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
        settle(target);
        return;
      }
      // Already close enough: show the day's dates now and rebase the offset
      // together, so a press as the days land reaches them without a jump.
      if (Math.abs(target * dayWidth - position) < LANDING_PX) {
        shiftTo(target);
        applyOffset();
      }
      const getSnap = createSnap(position, target * dayWidth, speed);
      const start = performance.now();
      const step = (now: number) => {
        const next = getSnap(Math.max(0, now - start));
        if (next.isDone) {
          settle(target);
          return;
        }
        // Rendering here, at low speed, cannot make the glide stutter.
        if (Math.abs(target * dayWidth - next.position) < LANDING_PX)
          shiftTo(target);
        moveTo(next.position);
        snap = { frame: requestAnimationFrame(step), target };
      };
      snap = { frame: requestAnimationFrame(step), target };
    };
    /** Whether a snap is close enough to its day and already showing its dates. */
    const isLanding = () =>
      !!snap &&
      shifted === snap.target &&
      Math.abs(snap.target * dayWidth - position) < LANDING_PX;
    const isOnDays = (target: EventTarget | null) =>
      target instanceof Element &&
      element.contains(target) &&
      !!target.closest("[role='table']");
    const measure = () => {
      const lane = element.querySelector("[data-calendar-slot-lane]");
      const width = lane ? lane.getBoundingClientRect().width / visibleDays : 0;
      if (width) dayWidth = width;
    };

    let wheel: {
      getAxis: ReturnType<typeof createWheelAxis>;
      track: ReturnType<typeof createWheelMomentum>;
      isCoasting: boolean;
      /** Stopped by something else; the rest of the gesture is ignored. */
      isMuted: boolean;
      idleTimer: number;
    } | null = null;
    const stopWheel = () => {
      window.clearTimeout(wheel?.idleTimer);
      wheel = null;
    };
    // Momentum keeps arriving after a press or Back has stopped the days, and
    // would otherwise start a new drag.
    const muteWheel = () => {
      if (wheel) wheel.isMuted = true;
    };
    const releaseDays = () => {
      if ((position || shifted) && !snap)
        snapTo(getWheelTarget(position, 0, dayWidth), 0);
    };
    const endWheel = () => {
      if (!wheel) return;
      stopWheel();
      releaseDays();
    };
    const onWheel = (event: WheelEvent) => {
      // Browsers report pinch zoom as a wheel event with ctrlKey set.
      if (event.ctrlKey || touch) return;
      // Read first: once the deltas are read, Firefox reports lines as pixels.
      const { deltaMode } = event;
      const { deltaX: dx, deltaY: dy } = event;
      if (deltaMode !== WheelEvent.DOM_DELTA_PIXEL) {
        // Mice that scroll sideways in lines step a day per notch.
        if (Math.abs(dx) <= Math.abs(dy)) return;
        measure();
        if (!dayWidth) return;
        if (event.cancelable) event.preventDefault();
        stopWheel();
        const from = snap?.target ?? Math.round(position / dayWidth);
        snapTo(from + Math.sign(dx), 0);
        return;
      }
      if (!wheel) {
        wheel = {
          getAxis: createWheelAxis(),
          track: createWheelMomentum(),
          isCoasting: false,
          isMuted: false,
          idleTimer: 0,
        };
        measure();
      }
      window.clearTimeout(wheel.idleTimer);
      wheel.idleTimer = window.setTimeout(endWheel, WHEEL_IDLE_MS);
      if (wheel.isMuted) {
        if (event.cancelable && Math.abs(dx) > Math.abs(dy))
          event.preventDefault();
        return;
      }
      const { axis, isSwitch } = wheel.getAxis(dx, dy);
      if (isSwitch) {
        // The other direction took over; measure the new one afresh.
        wheel.track = createWheelMomentum();
        wheel.isCoasting = false;
        if (axis === "y") releaseDays();
      }
      if (!dayWidth || axis === "y") return;
      // Otherwise the browser treats the swipe as Back or Forward, including
      // while the direction is still undecided.
      if (event.cancelable && (axis || Math.abs(dx) > Math.abs(dy)))
        event.preventDefault();
      if (!axis) return;

      const { speed, isCoasting } = wheel.track({
        deltaX: dx,
        time: event.timeStamp,
      });
      const wasCoasting = wheel.isCoasting;
      wheel.isCoasting = isCoasting;
      if (isCoasting && wasCoasting) return;
      holdSnap();
      moveTo(position + dx);
      if (isCoasting) snapTo(getWheelTarget(position, speed, dayWidth), speed);
    };

    let touch: {
      target: EventTarget;
      startX: number;
      startY: number;
      startPosition: number;
      axis: "x" | "y" | null;
      samples: { x: number; time: number }[];
      isCatch: boolean;
    } | null = null;
    // A touch keeps reporting to the element it started on, even once a new
    // render takes that element out of the calendar.
    const onLostTouch = (event: Event) => {
      if (!(event instanceof TouchEvent)) return;
      // While it is inside, the calendar's own listeners see the event.
      if (event.target instanceof Node && element.contains(event.target))
        return;
      if (event.type === "touchmove") onTouchMove(event);
      else endTouch(event);
    };
    const listenToTouch = (target: EventTarget, isListening: boolean) => {
      for (const type of ["touchmove", "touchend", "touchcancel"]) {
        if (isListening)
          target.addEventListener(type, onLostTouch, { passive: false });
        else target.removeEventListener(type, onLostTouch);
      }
    };
    const stopTouch = () => {
      if (touch) listenToTouch(touch.target, false);
      touch = null;
    };
    const onTouchStart = (event: TouchEvent) => {
      const point = event.touches[0];
      if (!point || !event.target || event.touches.length > 1) {
        endTouch();
        return;
      }
      // Controls outside the grid, such as the Now button, handle taps normally.
      if (!isOnDays(event.target)) return;
      stopWheel();
      measure();
      if (snap && isLanding()) settle(snap.target);
      const isCatch = snap !== null || position !== 0 || shifted !== 0;
      // Catch the days wherever a running snap or trackpad drag has got to.
      holdSnap();
      stopTouch();
      listenToTouch(event.target, true);
      touch = {
        target: event.target,
        startX: point.clientX,
        startY: point.clientY,
        startPosition: position,
        axis: null,
        samples: [{ x: point.clientX, time: event.timeStamp }],
        isCatch,
      };
    };
    const onTouchMove = (event: TouchEvent) => {
      const point = event.touches[0];
      if (!touch || !point) return;
      const dx = touch.startX - point.clientX;
      const dy = touch.startY - point.clientY;
      if (!touch.axis) {
        touch.axis = getTouchAxis(dx, dy);
        // Skip the undecided distance so the days do not jump, but keep the
        // rest: a quick flick may only report a movement or two.
        if (touch.axis === "x")
          touch.startX -= Math.sign(dx) * TOUCH_AXIS_LOCK_PX;
        // Scrolling the page lets go of days caught on their way.
        if (touch.axis === "y" && dayWidth && (position || shifted))
          snapTo(getTouchTarget(position, 0, dayWidth), 0);
      }
      if (touch.axis !== "x" || !dayWidth) return;
      // The page is already scrolling, so the drag belongs to the browser.
      if (!event.cancelable) {
        stopTouch();
        if (position || shifted)
          snapTo(getTouchTarget(position, 0, dayWidth), 0);
        return;
      }
      // Keeps the page still and stops the drag from clicking a shift.
      event.preventDefault();
      const { timeStamp: time } = event;
      touch.samples = [
        ...touch.samples.filter(
          (sample) => time - sample.time <= TOUCH_SPEED_WINDOW_MS,
        ),
        { x: point.clientX, time },
      ];
      moveTo(touch.startPosition + touch.startX - point.clientX);
    };
    const endTouch = (event?: TouchEvent) => {
      if (!touch) return;
      const { samples, isCatch, axis } = touch;
      stopTouch();
      // Stopping moving days is not a tap on the shift under the finger.
      if (isCatch && event?.cancelable) event.preventDefault();
      // A page scroll already let go of the days.
      if (axis === "y" && snap) return;
      if (!position && !shifted) {
        reset();
        return;
      }
      const first = samples[0];
      const last = samples.at(-1);
      // A finger that stopped before lifting has no speed left. A second
      // finger, or the browser cancelling the touch, ends it without one.
      const isMoving =
        event?.type === "touchend" &&
        first &&
        last &&
        event.timeStamp - last.time < TOUCH_SPEED_WINDOW_MS;
      const speed = isMoving
        ? getTouchSpeed(first.x - last.x, last.time - first.time)
        : 0;
      snapTo(getTouchTarget(position, speed, dayWidth), speed);
    };

    /** Where a snap, or a paused trackpad, would land the days. */
    const getLanding = () =>
      snap?.target ??
      (wheel && (position || shifted)
        ? getWheelTarget(position, 0, dayWidth)
        : null);
    /** Lands the days at once. */
    const finish = () => {
      const target = getLanding();
      muteWheel();
      if (target !== null) settle(target);
    };
    // Pressing moving days with a mouse stops them at the closest day, as a
    // finger does, rather than clicking whatever they carried under the
    // pointer. Days that are landing let the press through.
    let isMouseCatch = false;
    const onPointerDown = (event: PointerEvent) => {
      isMouseCatch = false;
      if (event.pointerType === "touch") return;
      // Elsewhere, such as the Now button, the click lands the days first.
      if (!isOnDays(event.target)) return;
      const target = getLanding();
      muteWheel();
      if (target === null) return;
      // Only a day already rendered as visible (non-inert) can receive the click.
      const isLanding =
        shifted === target &&
        Math.abs(target * dayWidth - position) < LANDING_PX;
      settle(isLanding ? target : Math.round(position / dayWidth));
      // Other buttons are not followed by a click to cancel.
      isMouseCatch = !isLanding && event.button === 0;
    };
    // Other controls see the settled date. This runs before their own click
    // handlers, including keyboard presses that have no pointer.
    const onClick = (event: MouseEvent) => {
      // A keyboard press is never the press that caught the days.
      if (isMouseCatch && event.detail > 0) {
        isMouseCatch = false;
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      // Landing would write the date into the URL just as a link leaves the
      // page, where the queued write can land on the next page's URL.
      if (isLeavingPage(event)) {
        muteWheel();
        holdSnap();
        return;
      }
      finish();
    };
    // Back and Forward replace the dates; the drag has nothing left to land.
    const onPopState = () => {
      muteWheel();
      stopTouch();
      reset();
    };

    // preventDefault needs listeners that are explicitly not passive.
    element.addEventListener("wheel", onWheel, { passive: false });
    element.addEventListener("touchstart", onTouchStart, { passive: true });
    element.addEventListener("touchmove", onTouchMove, { passive: false });
    element.addEventListener("touchend", endTouch, { passive: false });
    element.addEventListener("touchcancel", endTouch);
    window.addEventListener("pointerdown", onPointerDown, { capture: true });
    window.addEventListener("click", onClick, { capture: true });
    window.addEventListener("popstate", onPopState);
    return () => {
      stopWheel();
      stopTouch();
      reset();
      element.removeEventListener("wheel", onWheel);
      element.removeEventListener("touchstart", onTouchStart);
      element.removeEventListener("touchmove", onTouchMove);
      element.removeEventListener("touchend", endTouch);
      element.removeEventListener("touchcancel", endTouch);
      window.removeEventListener("pointerdown", onPointerDown, {
        capture: true,
      });
      window.removeEventListener("click", onClick, { capture: true });
      window.removeEventListener("popstate", onPopState);
    };
  }, [ref, enabled, visibleDays]);
}
