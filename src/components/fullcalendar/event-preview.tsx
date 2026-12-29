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

/** The mouse hovers one event at a time. Spare days are off screen. */
function getHoveredEvent() {
  return document.querySelector<HTMLElement>(`${EVENT}:hover:not([inert] *)`);
}

/** Lets the calendar report what moves its events without rendering for it. */
export function useEventPreviewController(): Controller {
  const [controller] = useState(() =>
    createEventPreviewController(getHoveredEvent),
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

  // The side panel already shows the selected event.
  useLayoutEffect(() => {
    controller.close();
  }, [controller, selectedEventId]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const listeners = new AbortController();
    const options = { capture: true, signal: listeners.signal };

    // Unlike mouseover, this ignores events that move under a still mouse.
    const onPointerMove = ({ pointerType, target }: PointerEvent) => {
      if (pointerType !== "mouse" || !(target instanceof Element)) return;
      controller.hover(target.closest<HTMLElement>(EVENT));
    };
    const onPointerDown = ({ pointerType }: PointerEvent) => {
      if (pointerType === "mouse") controller.close();
      else controller.touch();
    };
    // Only Tab. A click, or closing the side panel, also moves focus here.
    const onKeyUp = ({ key, target }: KeyboardEvent) => {
      const focused = key === "Tab" ? getFocusedEvent(target) : null;
      if (focused) controller.focus(focused);
    };
    // Runs first, so Escape closes the card before the side panel.
    const onKeyDown = (press: KeyboardEvent) => {
      if (press.key !== "Escape" || press.isComposing) return;
      if (controller.close()) press.stopPropagation();
    };

    container.addEventListener("pointermove", onPointerMove, options);
    container.addEventListener("pointerdown", onPointerDown, options);
    container.addEventListener("pointerleave", () => controller.hover(null), {
      signal: listeners.signal,
    });
    container.addEventListener("scroll", controller.scroll, options);
    container.addEventListener("keyup", onKeyUp, options);
    container.addEventListener("focusout", controller.blur, options);
    document.addEventListener("keydown", onKeyDown, options);
    return () => {
      listeners.abort();
      controller.close();
    };
  }, [controller, containerRef]);

  useEffect(() => {
    const container = containerRef.current;
    if (!event || !container) return;
    // Runs before the next paint, where a card without its event would jump to
    // the corner of the page.
    const removal = new MutationObserver(() => {
      if (!event.isConnected) controller.close();
    });
    removal.observe(container, { childList: true, subtree: true });
    const visibility = new IntersectionObserver((entries) => {
      if (!entries.at(-1)?.isIntersecting) controller.close();
    });
    visibility.observe(event);
    return () => {
      removal.disconnect();
      visibility.disconnect();
    };
  }, [controller, containerRef, event]);

  useLayoutEffect(() => {
    const focusable = event && isOpen ? getFocusable(event) : null;
    focusable?.setAttribute("aria-describedby", id);
    return () => focusable?.removeAttribute("aria-describedby");
  }, [event, isOpen, id]);

  if (!isOpen) return null;
  return (
    <PreviewCard open>
      <PreviewCardContent
        id={id}
        anchor={event}
        side="right"
        align="start"
        onPointerEnter={controller.enterCard}
        onPointerLeave={controller.leaveCard}
        // The card covers the grid, so the next wheel event has to reach it.
        onWheel={controller.scroll}
      >
        {content}
      </PreviewCardContent>
    </PreviewCard>
  );
}
