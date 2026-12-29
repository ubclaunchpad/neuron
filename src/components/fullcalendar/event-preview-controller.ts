export const OPEN_DELAY_MS = 500;
/** Long enough to cross the gap to the next event. */
export const CLOSE_DELAY_MS = 100;

type Preview<Target> = { target: Target; openedBy: "mouse" | "keyboard" };

/** Decides which event, if any, shows its preview, and when. */
export function createEventPreviewController<Target>() {
  let preview: Preview<Target> | null = null;
  let hovered: Target | null = null;
  // Covers opening and closing, so two pending changes can never compete.
  let timer: ReturnType<typeof setTimeout> | undefined;
  const listeners = new Set<() => void>();

  function show(next: Preview<Target> | null) {
    clearTimeout(timer);
    if (preview === next) return;
    preview = next;
    listeners.forEach((listener) => listener());
  }
  /** Also cancels a pending preview. Returns whether one was showing. */
  function close() {
    const wasOpen = preview !== null;
    show(null);
    return wasOpen;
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
      // Moving within an event neither restarts its delay nor reopens a
      // preview that was dismissed there.
      if (target === hovered) return;
      hovered = target;
      clearTimeout(timer);
      if (preview?.openedBy === "mouse") {
        if (!target) timer = setTimeout(close, CLOSE_DELAY_MS);
        else if (target !== preview.target) show({ target, openedBy: "mouse" });
      } else if (target) {
        timer = setTimeout(
          () => show({ target, openedBy: "mouse" }),
          OPEN_DELAY_MS,
        );
      }
    },
    focus: (target: Target) => show({ target, openedBy: "keyboard" }),
    blur: () => {
      if (preview?.openedBy === "keyboard") close();
    },
    /** Tabbing can scroll an event into view, so its preview stays. */
    scroll: () => {
      // The next mouse movement starts over, even on the same event.
      hovered = null;
      if (preview?.openedBy === "keyboard") clearTimeout(timer);
      else close();
    },
    /** The days slid sideways or changed, or the event left the view. */
    moveAway: () => {
      hovered = null;
      close();
    },
  };
}

export type EventPreviewController<Target> = ReturnType<
  typeof createEventPreviewController<Target>
>;
