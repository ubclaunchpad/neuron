"use client";

import {
  createPreviewCardHandle,
  PreviewCard,
  PreviewCardContent,
  PreviewCardTrigger,
  type PreviewCardHandle,
} from "@/components/ui/preview-card";
import {
  createContext,
  type ComponentProps,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

const DELAY_MS = 500;
const TRIGGER = "[data-slot='preview-card-trigger']";
const PreviewContext = createContext<{
  handle: PreviewCardHandle<string>;
  id: string;
} | null>(null);

export function EventPreviewTrigger({
  eventId,
  ...props
}: ComponentProps<"div"> & { eventId: string | null }) {
  const preview = useContext(PreviewContext);
  if (!preview || !eventId) return <div {...props} />;
  return (
    <PreviewCardTrigger
      handle={preview.handle}
      payload={eventId}
      delay={DELAY_MS}
      closeDelay={100}
      render={<div {...props} />}
    />
  );
}

// FullCalendar puts focus on the event around our trigger. The grid and
// scroller can also receive focus and contain many events, including inert days.
function eventElement(trigger: Element) {
  return trigger.parentElement?.closest("[tabindex], a");
}

function focusedTrigger(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return;
  const trigger = target.querySelector<HTMLElement>(TRIGGER);
  if (!trigger?.id || trigger.closest("[inert]")) return;
  return eventElement(trigger) === target ? trigger : undefined;
}

/** One card serves all events without changing FullCalendar's view options. */
export function EventPreviews({
  renderPreview,
  children,
}: {
  renderPreview?: (eventId: string) => ReactNode;
  children: ReactNode;
}) {
  const id = useId();
  const [preview] = useState(() => ({
    handle: createPreviewCardHandle<string>(),
    id,
  }));
  const described = useRef<Element | null>(null);

  return (
    <PreviewContext value={renderPreview ? preview : null}>
      {renderPreview && (
        <PreviewCard
          handle={preview.handle}
          onOpenChange={(open, { trigger }) => {
            described.current?.removeAttribute("aria-describedby");
            described.current =
              open && trigger ? (eventElement(trigger) ?? null) : null;
            described.current?.setAttribute("aria-describedby", id);
          }}
        >
          {({ payload }) => {
            const content = payload && renderPreview(payload);
            if (!content) return null;
            return (
              <PreviewCardContent id={id} side="right" align="start">
                {content}
              </PreviewCardContent>
            );
          }}
        </PreviewCard>
      )}
      {children}
    </PreviewContext>
  );
}

/** Base UI handles hover. The calendar also moves events under a still mouse. */
export function useEventPreview(selectedEventId: string | null) {
  const preview = useContext(PreviewContext);
  const wheelTimer = useRef<number | undefined>(undefined);
  // A swipe replaces dates mid-gesture. Close the old anchor but let the
  // timer find the event under the pointer once the new dates settle.
  const onDatesSet = useCallback(() => preview?.handle.close(), [preview]);
  const close = useCallback(() => {
    window.clearTimeout(wheelTimer.current);
    wheelTimer.current = undefined;
    preview?.handle.close();
  }, [preview]);

  useLayoutEffect(() => {
    close();
    return () => window.clearTimeout(wheelTimer.current);
  }, [close, selectedEventId]);

  useEffect(() => {
    if (!preview) return;
    const { handle, id } = preview;
    // A visible card takes Escape before the side panel.
    function onEscape(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.isComposing || !handle.isOpen) return;
      const card = document.getElementById(id);
      if (card?.checkVisibility({ visibilityProperty: true }))
        event.stopPropagation();
      close();
    }
    document.addEventListener("keydown", onEscape, true);
    return () => document.removeEventListener("keydown", onEscape, true);
  }, [preview, close]);

  if (!preview) return { onDatesSet };
  const { handle, id } = preview;

  function closeHover() {
    // Vertical scrolling can bring a keyboard-focused event into view.
    if (document.activeElement?.getAttribute("aria-describedby") !== id)
      handle.close();
  }

  function resumeHover(container: HTMLElement) {
    window.clearTimeout(wheelTimer.current);
    wheelTimer.current = window.setTimeout(() => {
      wheelTimer.current = undefined;
      if (handle.isOpen) return;
      const trigger = container.querySelector(`${TRIGGER}:hover`);
      if (trigger) handle.open(trigger.id);
    }, DELAY_MS);
  }

  // Sliding days do not fire scroll events. Keep waiting through the glide
  // only for a wheel gesture, never for a touch swipe.
  function onDayMove(container: HTMLElement) {
    if (!wheelTimer.current) return;
    if (handle.isOpen) handle.close();
    resumeHover(container);
  }

  const handlers: ComponentProps<"div"> = {
    onWheelCapture({ currentTarget }) {
      closeHover();
      resumeHover(currentTarget);
    },
    onMouseOver({ currentTarget }) {
      if (wheelTimer.current) resumeHover(currentTarget);
    },
    onPointerDownCapture: close,
    // Only Tab, never focus restored by a click or by the side panel.
    onKeyUpCapture({ key, target }) {
      if (key !== "Tab") return;
      const trigger = focusedTrigger(target);
      if (!trigger) return;
      // A pending hover must not replace the event we just tabbed to.
      close();
      handle.open(trigger.id);
    },
    onBlurCapture({ target }) {
      if (focusedTrigger(target)) close();
    },
  };

  return { onDatesSet, onScroll: closeHover, onDayMove, handlers };
}
