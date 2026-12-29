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

  // The side panel already shows the selected event.
  useLayoutEffect(() => {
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

    // Whether focus arriving now should open a card. A click, Enter and Escape
    // also bring focus here, as when the side panel closes. Screen readers can
    // move focus without any key reaching the page.
    let isNavigating = true;

    // Unlike mouseover, this ignores events that move under a still mouse.
    const onPointerMove = ({ pointerType, target }: PointerEvent) => {
      if (pointerType !== "mouse" || !(target instanceof Element)) return;
      controller.hover(target.closest<HTMLElement>(EVENT));
    };
    const onPress = () => {
      isNavigating = false;
      controller.close();
    };
    const onPointerLeave = ({ pointerType }: PointerEvent) => {
      if (pointerType === "mouse") controller.hover(null);
    };
    const onWheel = ({ ctrlKey }: WheelEvent) => {
      // Browsers report pinch zoom as a wheel event with ctrlKey set.
      if (!ctrlKey) controller.wheel();
    };
    // Describes the event while it receives focus, so it is announced.
    const onFocusIn = ({ target }: FocusEvent) => {
      const focused = isNavigating ? getFocusedEvent(target) : null;
      if (focused) controller.focus(focused);
    };
    // Runs first, so Escape closes the card before the side panel.
    const onKeyDown = (press: KeyboardEvent) => {
      isNavigating =
        press.key === "Tab" &&
        !press.altKey &&
        !press.ctrlKey &&
        !press.metaKey;
      if (press.key !== "Escape" || press.isComposing) return;
      if (controller.close()) press.stopPropagation();
    };

    const disconnect = controller.connect(() =>
      // Spare days are off screen.
      container.querySelector<HTMLElement>(`${EVENT}:hover:not([inert] *)`),
    );
    container.addEventListener("pointermove", onPointerMove, options);
    container.addEventListener("pointerleave", onPointerLeave, {
      signal: listeners.signal,
    });
    container.addEventListener("wheel", onWheel, { ...options, passive: true });
    container.addEventListener("scroll", controller.scroll, options);
    container.addEventListener("focusin", onFocusIn, options);
    container.addEventListener("focusout", controller.blur, options);
    document.addEventListener("pointerdown", onPress, options);
    document.addEventListener("keydown", onKeyDown, options);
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
        // Keeps the card off an open side panel.
        collisionBoundary={event?.closest("[data-calendar-view]") ?? undefined}
        side="right"
        align="start"
        // It covers neighbouring events. The side panel has the same details.
        clickThrough
      >
        {content}
      </PreviewCardContent>
    </PreviewCard>
  );
}
