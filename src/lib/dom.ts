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
