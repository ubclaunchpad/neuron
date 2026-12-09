"use client";

import { Button } from "@/components/ui/button";
import { ArrowDown, ArrowUp } from "lucide-react";
import { useEffect, useState } from "react";

function getScrollContainer(marker: HTMLElement) {
  for (
    let parent = marker.parentElement;
    parent;
    parent = parent.parentElement
  ) {
    if (["auto", "scroll"].includes(getComputedStyle(parent).overflowY)) {
      return parent;
    }
  }
  return null;
}

function getCenterOffset(marker: HTMLElement, scroller: HTMLElement) {
  const markerBounds = marker.getBoundingClientRect();
  const scrollBounds = scroller.getBoundingClientRect();
  return (
    markerBounds.top +
    markerBounds.height / 2 -
    (scrollBounds.top + scroller.clientTop + scroller.clientHeight / 2)
  );
}

export function FullCalendarNowButton({ marker }: { marker: HTMLElement }) {
  const [position, setPosition] = useState<"above" | "visible" | "below">(
    "visible",
  );

  useEffect(() => {
    const scroller = getScrollContainer(marker);
    if (!scroller) return;

    const updatePosition = () => {
      const bounds = scroller.getBoundingClientRect();
      const markerBounds = marker.getBoundingClientRect();
      const top = bounds.top + scroller.clientTop;
      setPosition(
        markerBounds.bottom <= top
          ? "above"
          : markerBounds.top >= top + scroller.clientHeight
            ? "below"
            : "visible",
      );
    };
    scroller.addEventListener("scroll", updatePosition, { passive: true });
    const observer = new ResizeObserver(updatePosition);
    observer.observe(scroller);
    const markerObserver = new MutationObserver(updatePosition);
    markerObserver.observe(marker, {
      attributes: true,
      attributeFilter: ["style"],
    });
    return () => {
      scroller.removeEventListener("scroll", updatePosition);
      observer.disconnect();
      markerObserver.disconnect();
    };
  }, [marker]);

  const centerNow = () => {
    const scroller = getScrollContainer(marker);
    if (!scroller) return;

    scroller.scrollTo({
      top: scroller.scrollTop + getCenterOffset(marker, scroller),
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
  };

  if (position === "visible") return null;
  const Arrow = position === "below" ? ArrowDown : ArrowUp;

  return (
    <Button
      variant="outline"
      size="sm"
      className="absolute bottom-6 left-1/2 z-20 -translate-x-1/2 shadow-md"
      aria-label="Scroll to current time"
      onClick={centerNow}
    >
      <Arrow aria-hidden />
      Now
    </Button>
  );
}
