export const OPEN_DELAY_MS = 500;
/** Long enough to cross the gap to the card, or on to the next event. */
export const CLOSE_DELAY_MS = 100;

type Preview<Target> = { target: Target; openedBy: "mouse" | "keyboard" };

/**
 * Decides which event, if any, shows its preview. One timer covers opening and
 * closing, so two pending changes can never compete.
 *
 * `getHovered` finds the event under a mouse that may not have moved since the
 * events beneath it did.
 */
export function createEventPreviewController<Target>(
  getHovered: () => Target | null,
) {
  let preview: Preview<Target> | null = null;
  let hovered: Target | null = null;
  let isOnCard = false;
  // Touch leaves elements hovered after a tap or swipe.
  let isUsingMouse = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const listeners = new Set<() => void>();

  function show(next: Preview<Target> | null) {
    clearTimeout(timer);
    if (preview === next) return;
    preview = next;
    if (!next) isOnCard = false;
    listeners.forEach((listener) => listener());
  }
  function schedule(action: () => void, delay: number) {
    clearTimeout(timer);
    timer = setTimeout(action, delay);
  }
  function closeSoon() {
    if (preview?.openedBy === "mouse" && !isOnCard)
      schedule(close, CLOSE_DELAY_MS);
  }
  /** Cancels a pending preview too. Returns whether one was showing. */
  function close() {
    const wasOpen = preview !== null;
    show(null);
    return wasOpen;
  }
  function openWhenStill() {
    if (!isUsingMouse) return;
    schedule(() => {
      if (preview) return;
      hovered = getHovered();
      if (hovered) show({ target: hovered, openedBy: "mouse" });
    }, OPEN_DELAY_MS);
  }

  return {
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    getPreview: () => preview,
    close,

    /** The mouse moved onto an event, or off every event. */
    hover: (target: Target | null) => {
      isUsingMouse = true;
      // Moving within an event neither restarts its delay nor reopens a
      // preview that was dismissed there.
      if (target === hovered) return;
      hovered = target;
      if (preview?.openedBy === "mouse") {
        if (!target) closeSoon();
        else if (target === preview.target) clearTimeout(timer);
        else show({ target, openedBy: "mouse" });
      } else if (target) {
        schedule(() => show({ target, openedBy: "mouse" }), OPEN_DELAY_MS);
      } else {
        clearTimeout(timer);
      }
    },
    // Entering the card can be reported before leaving the event.
    enterCard: () => {
      isOnCard = true;
      clearTimeout(timer);
    },
    leaveCard: () => {
      isOnCard = false;
      closeSoon();
    },
    /** A finger or pen took over from the mouse. */
    touch: () => {
      isUsingMouse = false;
      hovered = null;
      close();
    },
    focus: (target: Target) => {
      show({ target, openedBy: "keyboard" });
    },
    blur: () => {
      if (preview?.openedBy === "keyboard") close();
    },
    /** Scrolling can bring a focused event into view, so it keeps its preview. */
    scroll: () => {
      if (preview?.openedBy === "mouse") close();
      openWhenStill();
    },
    /** The days slid sideways or were replaced. */
    moveDays: () => {
      close();
      openWhenStill();
    },
  };
}

export type EventPreviewController<Target> = ReturnType<
  typeof createEventPreviewController<Target>
>;
