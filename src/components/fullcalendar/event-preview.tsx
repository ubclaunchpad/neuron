"use client";

import { PreviewCard, PreviewCardContent } from "@/components/ui/preview-card";
import {
  type ReactNode,
  type RefObject,
  useEffect,
  useId,
  useLayoutEffect,
  useState,
  useSyncExternalStore,
} from "react";
import {
  createEventPreviewController,
  type EventPreviewController,
} from "./event-preview-controller";

const EVENT = "[data-event-preview]";

type Controller = EventPreviewController<HTMLElement>;

/** Lets the calendar report what moves its events without rendering for it. */
export function useEventPreviewController(): Controller {
  const [controller] = useState(() =>
    createEventPreviewController<HTMLElement>(),
  );
  return controller;
}

/** FullCalendar puts focus on an element of its own around the event. */
function getFocusable(event: Element) {
  return event.parentElement?.closest("[tabindex], a") ?? null;
}

/** The grid can take focus too, and contains many events. */
function getFocusedEvent(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return null;
  const event = target.querySelector<HTMLElement>(EVENT);
  if (!event || event.closest("[inert]")) return null;
  return getFocusable(event) === target ? event : null;
}

/**
 * One card for every event, so hovering renders the card and not the calendar.
 * Events opt in with `data-event-preview`, which holds their ID.
 */
export function EventPreview({
  controller,
  containerRef,
  selectedEventId,
  renderPreview,
}: {
  controller: Controller;
  containerRef: RefObject<HTMLElement | null>;
  selectedEventId: string | null;
  renderPreview: (eventId: string) => ReactNode;
}) {
  const id = useId();
  const preview = useSyncExternalStore(
    controller.subscribe,
    controller.getPreview,
    () => null,
  );
  const event = preview?.target ?? null;
  const eventId = event?.dataset.eventPreview;
  const content = eventId ? renderPreview(eventId) : null;
  const isOpen = !!content;

  // The side panel already shows the selected event, and returns focus to it
  // when it closes.
  useLayoutEffect(() => {
    controller.act();
    controller.close();
  }, [controller, selectedEventId]);

  // Otherwise an event with nothing to show would still take an Escape.
  useLayoutEffect(() => {
    if (event && !isOpen) controller.close();
  }, [controller, event, isOpen]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const listeners = new AbortController();
    const options = { capture: true, signal: listeners.signal };

    const onPointerDown = ({ pointerType }: PointerEvent) => {
      // Unlike a touch, a mouse press may never report its release: a menu can
      // open, or the button come up outside the window.
      if (pointerType === "mouse") controller.act();
      else controller.touch();
      controller.close();
    };
    let mouse: { x: number; y: number } | null = null;

    // Unlike mouseover, this ignores events that move under a still mouse.
    const onPointerMove = (move: PointerEvent) => {
      if (move.pointerType !== "mouse" || !(move.target instanceof Element))
        return;
      mouse = { x: move.clientX, y: move.clientY };
      controller.hover(move.target.closest<HTMLElement>(EVENT));
    };
    const onPointerLeave = ({ pointerType }: PointerEvent) => {
      if (pointerType !== "mouse") return;
      mouse = null;
      controller.hover(null);
    };
    const onWheel = ({ ctrlKey, clientX, clientY }: WheelEvent) => {
      // Browsers report pinch zoom as a wheel event with ctrlKey set.
      if (ctrlKey) return;
      mouse = { x: clientX, y: clientY };
      controller.wheel();
    };
    // Browsers can leave :hover stale until the mouse moves.
    const findHovered = () => {
      const target =
        mouse && document.elementFromPoint(mouse.x, mouse.y)?.closest(EVENT);
      if (!(target instanceof HTMLElement) || !container.contains(target))
        return null;
      // Spare days are off screen.
      return target.closest("[inert]") ? null : target;
    };
    // On focus rather than keyup, so the description is there to announce.
    const onFocusIn = ({ target }: FocusEvent) => {
      const focused = getFocusedEvent(target);
      if (focused) controller.focus(focused);
    };
    // Runs first, so Escape closes the card before the side panel.
    const onKeyDown = (press: KeyboardEvent) => {
      if (press.key === "Tab") controller.tab();
      if (["Enter", " ", "Escape"].includes(press.key)) controller.act();
      if (press.key !== "Escape" || press.isComposing) return;
      if (controller.close()) press.stopPropagation();
    };

    const disconnect = controller.connect(findHovered);
    container.addEventListener("pointermove", onPointerMove, options);
    container.addEventListener("pointerleave", onPointerLeave, {
      signal: listeners.signal,
    });
    container.addEventListener("wheel", onWheel, { ...options, passive: true });
    container.addEventListener("scroll", controller.scroll, options);
    container.addEventListener("focusin", onFocusIn, options);
    container.addEventListener("focusout", controller.blur, options);
    document.addEventListener("pointerdown", onPointerDown, options);
    document.addEventListener("pointerup", controller.act, options);
    document.addEventListener("pointercancel", controller.act, options);
    document.addEventListener("keydown", onKeyDown, options);
    // Coming back to the page restores its focus too.
    window.addEventListener("focus", controller.act, {
      signal: listeners.signal,
    });
    return () => {
      listeners.abort();
      disconnect();
    };
  }, [controller, containerRef]);

  useEffect(() => {
    const container = containerRef.current;
    if (!event || !container) return;
    // Runs before the next paint, where a card without its event would jump to
    // the corner of the page.
    const removal = new MutationObserver(() => {
      if (!event.isConnected) controller.moveAway();
    });
    removal.observe(container, { childList: true, subtree: true });
    const visibility = new IntersectionObserver((entries) => {
      if (!entries.at(-1)?.isIntersecting) controller.moveAway();
    });
    visibility.observe(event);
    return () => {
      removal.disconnect();
      visibility.disconnect();
    };
  }, [controller, containerRef, event]);

  const isFocused = isOpen && preview?.openedBy === "keyboard";
  useLayoutEffect(() => {
    const focusable = event && isFocused ? getFocusable(event) : null;
    focusable?.setAttribute("aria-describedby", id);
    return () => focusable?.removeAttribute("aria-describedby");
  }, [event, isFocused, id]);

  if (!isOpen) return null;
  return (
    <PreviewCard open>
      <PreviewCardContent
        id={id}
        anchor={event}
        // Keeps the card off an open side panel.
        collisionBoundary={event?.closest("[data-calendar-view]") ?? undefined}
        side="right"
        align="start"
        // It covers neighbouring events. The side panel has the same details.
        clickThrough
        layer="page"
      >
        {content}
      </PreviewCardContent>
    </PreviewCard>
  );
}
