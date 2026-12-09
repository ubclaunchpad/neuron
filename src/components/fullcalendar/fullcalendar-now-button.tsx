"use client";

import { Button } from "@/components/ui/button";
import {
  getOffsetWithin,
  getScrollParent,
  preferredScrollBehavior,
} from "@/lib/dom";
import { ArrowDown, ArrowUp } from "lucide-react";
import { useEffect, useState } from "react";

export function FullCalendarNowButton({ marker }: { marker: HTMLElement }) {
  const [position, setPosition] = useState<"above" | "visible" | "below">(
    "visible",
  );

  useEffect(() => {
    const scroller = getScrollParent(marker);
    if (!scroller) return;

    const updatePosition = () => {
      const top = getOffsetWithin(marker, scroller);
      setPosition(
        top + marker.offsetHeight <= 0
          ? "above"
          : top >= scroller.clientHeight
            ? "below"
            : "visible",
      );
    };
    scroller.addEventListener("scroll", updatePosition, { passive: true });
    const resizeObserver = new ResizeObserver(updatePosition);
    resizeObserver.observe(scroller);
    const markerObserver = new MutationObserver(updatePosition);
    markerObserver.observe(marker, {
      attributes: true,
      attributeFilter: ["style"],
    });
    return () => {
      scroller.removeEventListener("scroll", updatePosition);
      resizeObserver.disconnect();
      markerObserver.disconnect();
    };
  }, [marker]);

  const centerNow = () => {
    const scroller = getScrollParent(marker);
    if (!scroller) return;

    scroller.scrollTo({
      top:
        scroller.scrollTop +
        getOffsetWithin(marker, scroller) +
        (marker.offsetHeight - scroller.clientHeight) / 2,
      behavior: preferredScrollBehavior(),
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
