import { onUserScroll, scrollToElement } from "@/lib/dom";
import { type ReactNode, type RefObject, useEffect, useRef } from "react";

// Wait for scrolling to settle before picking the active section.
const SCROLL_SETTLE_MS = 200;
// How long a clicked anchor stays active while its section scrolls into view.
const PROGRAMMATIC_SCROLL_MS = 400;

type ScrollspyProps = {
  children: ReactNode;
  /** The vertical scroller containing sections whose ids match the anchors. */
  targetRef: RefObject<HTMLElement | null>;
  className?: string;
  /** Anchors are marked with `data-{dataAttribute}-anchor="<section id>"`. */
  dataAttribute?: string;
  onActiveChange?: (id: string | null) => void;
};

/**
 * Marks the anchor for the most visible section with `data-active="true"` and
 * mirrors it in the URL fragment. Clicking an anchor scrolls to its section.
 */
export function Scrollspy({
  children,
  targetRef,
  className,
  dataAttribute = "scrollspy",
  onActiveChange,
}: ScrollspyProps) {
  const selfRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const nav = selfRef.current;
    const scroller = targetRef.current;
    if (!nav || !scroller) return;

    const anchorAttribute = `data-${dataAttribute}-anchor`;
    const anchors = Array.from(
      nav.querySelectorAll<HTMLElement>(`[${anchorAttribute}]`),
    );
    const anchorIds = anchors.map((anchor) =>
      anchor.getAttribute(anchorAttribute),
    );
    const getHashId = () => window.location.hash.slice(1) || null;
    const findSection = (id: string) =>
      scroller.querySelector<HTMLElement>(`#${CSS.escape(id)}`);

    const setActive = (id: string | null) => {
      anchors.forEach((anchor, index) => {
        if (anchorIds[index] === id) anchor.setAttribute("data-active", "true");
        else anchor.removeAttribute("data-active");
      });
      onActiveChange?.(id);
    };

    const setFragment = (id: string) => {
      if (getHashId() !== id) window.history.replaceState({}, "", `#${id}`);
      setActive(id);
    };

    const getMostVisibleSectionId = () => {
      const root = scroller.getBoundingClientRect();
      let firstId: string | null = null;
      let bestId: string | null = null;
      let bestVisible = 0;
      for (const id of anchorIds) {
        const section = id && findSection(id);
        if (!section) continue;
        firstId ??= id;
        const rect = section.getBoundingClientRect();
        const visible =
          Math.min(rect.bottom, root.bottom) - Math.max(rect.top, root.top);
        if (visible > bestVisible + 1) {
          bestVisible = visible;
          bestId = id;
        }
      }
      return bestId ?? firstId;
    };

    // Before sections render, fall back to the first anchor.
    const hashId = getHashId();
    const initialId = anchorIds.includes(hashId)
      ? hashId
      : (getMostVisibleSectionId() ?? anchorIds[0] ?? null);
    if (initialId && !hashId)
      window.history.replaceState({}, "", `#${initialId}`);
    setActive(initialId);

    // Keep a clicked anchor active until its scroll finishes or the user takes over.
    let isProgrammaticScroll = false;
    let programmaticTimeout: number | undefined;
    const endProgrammaticScroll = () => {
      isProgrammaticScroll = false;
      window.clearTimeout(programmaticTimeout);
    };

    const handleClick = (event: MouseEvent) => {
      const anchor = (event.target as Element | null)?.closest<HTMLElement>(
        `[${anchorAttribute}]`,
      );
      const id = anchor?.getAttribute(anchorAttribute);
      if (!anchor || !id) return;
      event.preventDefault();

      setFragment(id);
      endProgrammaticScroll();
      isProgrammaticScroll = true;
      programmaticTimeout = window.setTimeout(
        endProgrammaticScroll,
        PROGRAMMATIC_SCROLL_MS,
      );
      anchor.scrollIntoView({ block: "nearest", inline: "nearest" });
      const section = findSection(id);
      if (section) scrollToElement(section, { scroller });
    };

    let scrollTimeout: number | undefined;
    const handleScroll = () => {
      window.clearTimeout(scrollTimeout);
      scrollTimeout = window.setTimeout(() => {
        if (isProgrammaticScroll) return;
        const id = getMostVisibleSectionId();
        if (id) setFragment(id);
      }, SCROLL_SETTLE_MS);
    };

    const handleHashChange = () => setActive(getHashId());

    nav.addEventListener("click", handleClick);
    scroller.addEventListener("scroll", handleScroll, { passive: true });
    window.addEventListener("hashchange", handleHashChange);
    const unsubscribeUserScroll = onUserScroll(scroller, endProgrammaticScroll);
    return () => {
      nav.removeEventListener("click", handleClick);
      scroller.removeEventListener("scroll", handleScroll);
      window.removeEventListener("hashchange", handleHashChange);
      unsubscribeUserScroll();
      window.clearTimeout(scrollTimeout);
      endProgrammaticScroll();
    };
  }, [dataAttribute, targetRef, onActiveChange]);

  return (
    <div data-slot="scrollspy" className={className} ref={selfRef}>
      {children}
    </div>
  );
}
