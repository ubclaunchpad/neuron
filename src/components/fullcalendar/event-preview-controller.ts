export const OPEN_DELAY_MS = 500;
/** Long enough to cross the gap to the next event. */
export const CLOSE_DELAY_MS = 100;

type Preview<Target> = { target: Target; openedBy: "mouse" | "keyboard" };

/**
 * - `hover`: the mouse moved onto an event.
 * - `rest`: a wheel gesture may have brought one under a still mouse.
 * - `close`: the mouse left the event.
 */
type Pending = "hover" | "rest" | "close";

/**
 * Decides which event, if any, shows its preview. One timer covers opening and
 * closing, so two pending changes can never compete.
 */
export function createEventPreviewController<Target>() {
  let getHovered: () => Target | null = () => null;
  let preview: Preview<Target> | null = null;
  let hovered: Target | null = null;
  let pending: Pending | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const listeners = new Set<() => void>();

  function cancel() {
    clearTimeout(timer);
    pending = null;
  }
  function show(next: Preview<Target> | null) {
    cancel();
    if (preview === next) return;
    preview = next;
    listeners.forEach((listener) => listener());
  }
  /** Cancels a pending preview too. Returns whether one was showing. */
  function close() {
    const wasOpen = preview !== null;
    show(null);
    return wasOpen;
  }
  function schedule(next: Pending) {
    cancel();
    pending = next;
    timer = setTimeout(
      () => {
        pending = null;
        if (next === "close") close();
        // Only a mouse that moved takes over from the keyboard.
        else if (next === "hover" || preview?.openedBy !== "keyboard")
          openHovered();
      },
      next === "close" ? CLOSE_DELAY_MS : OPEN_DELAY_MS,
    );
  }
  /** Looks again, since the events may have moved while waiting. */
  function openHovered() {
    hovered = getHovered();
    if (hovered && hovered !== preview?.target)
      show({ target: hovered, openedBy: "mouse" });
  }
  /** Closes, and lets a wait already under way start over. */
  function closeWhileMoving() {
    const wait = pending;
    close();
    if (wait === "hover" || wait === "rest") schedule(wait);
  }

  return {
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    getPreview: () => preview,
    close,

    /** Starts previewing, given how to find the event under the mouse. */
    connect: (findHovered: () => Target | null) => {
      getHovered = findHovered;
      return () => {
        getHovered = () => null;
        hovered = null;
        close();
      };
    },
    /** The mouse moved onto an event, or off every event. */
    hover: (target: Target | null) => {
      // Moving within an event neither restarts its delay nor reopens a
      // preview that was dismissed there.
      if (target === hovered) return;
      hovered = target;
      if (preview?.openedBy === "mouse") {
        if (!target) schedule("close");
        else if (target === preview.target) cancel();
        else show({ target, openedBy: "mouse" });
      } else if (target) {
        schedule("hover");
      } else {
        cancel();
      }
    },
    focus: (target: Target) => {
      show({ target, openedBy: "keyboard" });
    },
    blur: () => {
      if (preview?.openedBy === "keyboard") close();
    },
    /**
     * Only a wheel or trackpad leads to a preview without moving the mouse.
     * Events also move for touch, new dates and a resized calendar.
     */
    wheel: () => {
      if (pending !== "hover" && pending !== "close") schedule("rest");
    },
    /** Scrolling can bring a focused event into view, so it keeps its preview. */
    scroll: () => {
      if (preview?.openedBy !== "keyboard") closeWhileMoving();
      else if (pending) schedule(pending);
    },
    /** The days slid sideways or were replaced. */
    moveDays: closeWhileMoving,
  };
}

export type EventPreviewController<Target> = ReturnType<
  typeof createEventPreviewController<Target>
>;
