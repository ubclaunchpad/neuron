export function isVerticalScroller(element: Element) {
  return ["auto", "scroll"].includes(getComputedStyle(element).overflowY);
}

export function getScrollParent(element: HTMLElement) {
  for (
    let parent = element.parentElement;
    parent;
    parent = parent.parentElement
  ) {
    if (isVerticalScroller(parent)) return parent;
  }
  return null;
}

/** Distance from the top of the scroller's visible area to the element's top edge. */
export function getOffsetWithin(element: Element, scroller: HTMLElement) {
  return (
    element.getBoundingClientRect().top -
    scroller.getBoundingClientRect().top -
    scroller.clientTop
  );
}

export function preferredScrollBehavior(): ScrollBehavior {
  return matchMedia("(prefers-reduced-motion: reduce)").matches
    ? "instant"
    : "smooth";
}

/**
 * Like `scrollIntoView`, but moves only the nearest vertical scroller so
 * page-level `overflow-hidden` containers stay put. `start` and `nearest`
 * honor the element's scroll margins; `nearest` does nothing when the element
 * is already fully visible.
 */
export function scrollToElement(
  element: HTMLElement,
  {
    block = "start",
    behavior = preferredScrollBehavior(),
    scroller = getScrollParent(element),
  }: {
    block?: "start" | "center" | "nearest";
    behavior?: ScrollBehavior;
    scroller?: HTMLElement | null;
  } = {},
) {
  if (!scroller) return;
  const offset = getOffsetWithin(element, scroller);
  const style = getComputedStyle(element);
  const marginTop = parseFloat(style.scrollMarginTop) || 0;
  let top: number;
  if (block === "center") {
    top = offset + (element.offsetHeight - scroller.clientHeight) / 2;
  } else if (block === "start") {
    top = offset - marginTop;
  } else {
    const marginBottom = parseFloat(style.scrollMarginBottom) || 0;
    const overflowBottom =
      offset + element.offsetHeight + marginBottom - scroller.clientHeight;
    if (offset - marginTop < 0) top = offset - marginTop;
    // Elements taller than the scroller keep their top edge in view.
    else if (overflowBottom > 0)
      top = Math.min(overflowBottom, offset - marginTop);
    else return;
  }
  scroller.scrollTo({ top: scroller.scrollTop + top, behavior });
}

/** Halts an in-flight smooth scroll at the current position. */
export function stopScroll(scroller: HTMLElement) {
  scroller.scrollTo({ top: scroller.scrollTop, behavior: "instant" });
}

const SCROLL_KEYS = new Set([
  "ArrowUp",
  "ArrowDown",
  "PageUp",
  "PageDown",
  "Home",
  "End",
  " ",
]);

/**
 * Calls `onScroll` when the user starts scrolling `scroller` themselves, so
 * programmatic scrolls can yield. Returns an unsubscribe function.
 */
export function onUserScroll(scroller: HTMLElement, onScroll: () => void) {
  const onKeyDown = (event: KeyboardEvent) => {
    if (SCROLL_KEYS.has(event.key)) onScroll();
  };
  const passive = { passive: true };
  scroller.addEventListener("wheel", onScroll, passive);
  scroller.addEventListener("touchstart", onScroll, passive);
  scroller.addEventListener("pointerdown", onScroll);
  scroller.addEventListener("keydown", onKeyDown);
  return () => {
    scroller.removeEventListener("wheel", onScroll);
    scroller.removeEventListener("touchstart", onScroll);
    scroller.removeEventListener("pointerdown", onScroll);
    scroller.removeEventListener("keydown", onKeyDown);
  };
}
