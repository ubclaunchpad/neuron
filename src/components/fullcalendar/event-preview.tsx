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

/**
 * One card for every event, so hovering renders the card and not the calendar.
 * Events opt in with `data-event-preview`, which holds their ID.
 */
export function EventPreview({
  controller,
  containerRef,
  renderPreview,
}: {
  controller: Controller;
  containerRef: RefObject<HTMLElement | null>;
  renderPreview: (eventId: string) => ReactNode;
}) {
  const id = useId();
  const preview = useSyncExternalStore(
    controller.subscribe,
    controller.getPreview,
    () => null,
  );
  const event = preview?.target;
  const eventId = event?.dataset.eventPreview;
  const content = eventId ? renderPreview(eventId) : null;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const listeners = new AbortController();
    const options = { capture: true, signal: listeners.signal };
    // True only while Tab is down. Closing the side panel or coming back to the
    // page also focuses an event.
    let isTabbing = false;
    const stopTabbing = () => {
      isTabbing = false;
    };

    // Unlike mouseover, this ignores events that move under a still mouse.
    const onPointerMove = ({ pointerType, target }: PointerEvent) => {
      if (pointerType === "mouse" && target instanceof Element)
        controller.hover(target.closest<HTMLElement>(EVENT));
    };
    const onFocusIn = ({ target }: FocusEvent) => {
      if (!isTabbing || !(target instanceof HTMLElement)) return;
      const focused = target.querySelector<HTMLElement>(EVENT);
      // The grid can take focus too, and contains many events.
      if (focused && getFocusable(focused) === target)
        controller.focus(focused);
    };
    // Runs first, so Escape closes the card before the side panel.
    const onKeyDown = (press: KeyboardEvent) => {
      isTabbing = press.key === "Tab";
      // Escape can also cancel text composition, as in Japanese input.
      if (press.key !== "Escape" || press.isComposing) return;
      if (controller.close()) press.stopPropagation();
    };

    container.addEventListener("pointermove", onPointerMove, options);
    container.addEventListener("pointerleave", () => controller.hover(null), {
      signal: listeners.signal,
    });
    container.addEventListener("scroll", controller.scroll, options);
    container.addEventListener("focusin", onFocusIn, options);
    container.addEventListener("focusout", controller.blur, options);
    document.addEventListener("pointerdown", controller.close, options);
    document.addEventListener("keydown", onKeyDown, options);
    document.addEventListener("keyup", stopTabbing, options);
    // Switching windows can lose the keyup.
    window.addEventListener("blur", stopTabbing, { signal: listeners.signal });
    return () => {
      listeners.abort();
      controller.moveAway();
    };
  }, [controller, containerRef]);

  useEffect(() => {
    if (!event) return;
    const visibility = new IntersectionObserver((entries) => {
      if (!entries.at(-1)?.isIntersecting) controller.moveAway();
    });
    visibility.observe(event);
    return () => visibility.disconnect();
  }, [controller, event]);

  const isFocused = !!content && preview?.openedBy === "keyboard";
  useLayoutEffect(() => {
    const focusable = event && isFocused ? getFocusable(event) : null;
    focusable?.setAttribute("aria-describedby", id);
    return () => focusable?.removeAttribute("aria-describedby");
  }, [event, isFocused, id]);

  if (!content) return null;
  return (
    <PreviewCard open>
      <PreviewCardContent
        id={id}
        anchor={event}
        // Keeps the card off an open side panel.
        collisionBoundary={event?.closest("[data-calendar-view]") ?? undefined}
        side="right"
        align="start"
      >
        {content}
      </PreviewCardContent>
    </PreviewCard>
  );
}
