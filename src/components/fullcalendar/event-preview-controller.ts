export const OPEN_DELAY_MS = 500;
/** Long enough to cross the gap to the next event. */
export const CLOSE_DELAY_MS = 100;
/** How soon the events must move for a wheel event to have moved them. */
export const WHEEL_WINDOW_MS = 200;
/** How long a side panel can take to close and return focus. */
export const RETURN_FOCUS_MS = 500;

type Preview<Target> = { target: Target; openedBy: "mouse" | "keyboard" };

/**
 * - `hover`: the mouse moved onto an event.
 * - `rest`: a wheel gesture is moving the events under a still mouse.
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
  let wheeledAt = -Infinity;
  let actedAt = -Infinity;
  const listeners = new Set<() => void>();

  function cancel() {
    clearTimeout(timer);
    pending = null;
  }
  function set(next: Preview<Target> | null) {
    if (preview === next) return;
    preview = next;
    listeners.forEach((listener) => listener());
  }
  function show(next: Preview<Target> | null) {
    cancel();
    set(next);
  }
  /** Unlike closing, leaves a wait under way. */
  function hide() {
    if (pending === "close") cancel();
    set(null);
  }
  /**
   * Dismisses the preview or cancels a pending one, even as the events keep
   * moving. Returns whether one was showing.
   */
  function close() {
    const wasOpen = preview !== null;
    wheeledAt = -Infinity;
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
    if (!hovered) return;
    // A focused event's card now follows the mouse.
    if (hovered !== preview?.target || preview.openedBy !== "mouse")
      show({ target: hovered, openedBy: "mouse" });
  }
  /**
   * Waits for moving events to rest, if a mouse movement or wheel gesture led
   * here. Events also move for touch, new dates and a resized calendar.
   */
  function waitForRest() {
    if (pending === "hover") schedule("hover");
    else if (
      pending === "rest" ||
      performance.now() - wheeledAt < WHEEL_WINDOW_MS
    )
      schedule("rest");
    // Nobody dismissed the preview, so any mouse movement can bring it back.
    else hovered = null;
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
    /**
     * A click, Enter, Escape or Back can close a side panel, which returns
     * focus to an event nobody navigated to.
     */
    act: () => {
      actedAt = performance.now();
    },
    /** A press lasts until the next `act`. A long one can focus an event. */
    press: () => {
      actedAt = Infinity;
      close();
    },
    /** Tabbing right after closing a panel is still navigating. */
    tab: () => {
      actedAt = -Infinity;
    },
    focus: (target: Target) => {
      if (performance.now() - actedAt < RETURN_FOCUS_MS) return;
      // Moving the mouse where it already was can take over again.
      hovered = null;
      show({ target, openedBy: "keyboard" });
    },
    blur: () => {
      if (preview?.openedBy === "keyboard") close();
    },
    /** Does nothing until the events move, which not every wheel event does. */
    wheel: () => {
      wheeledAt = performance.now();
    },
    /** Scrolling can bring a focused event into view, so it keeps its preview. */
    scroll: () => {
      waitForRest();
      if (preview?.openedBy === "mouse") hide();
    },
    /** The previewed event slid sideways, left the view or was replaced. */
    moveAway: () => {
      waitForRest();
      hide();
    },
  };
}

export type EventPreviewController<Target> = ReturnType<
  typeof createEventPreviewController<Target>
>;
