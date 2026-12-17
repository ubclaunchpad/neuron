"use client";

import type { Route } from "next";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

export function useUnsavedChangesGuard(enabled: boolean) {
  const router = useRouter();
  const [destination, setDestination] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const beforeUnload = (event: BeforeUnloadEvent) => event.preventDefault();
    // Catch sidebar links before Next handles client-side navigation.
    const onClick = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      )
        return;
      const link =
        event.target instanceof Element
          ? event.target.closest("a[href]")
          : null;
      if (
        !(link instanceof HTMLAnchorElement) ||
        (link.target && link.target !== "_self") ||
        link.hasAttribute("download") ||
        link.origin !== location.origin ||
        (link.pathname === location.pathname && link.search === location.search)
      )
        return;
      event.preventDefault();
      event.stopPropagation();
      setDestination(link.href);
    };
    window.addEventListener("beforeunload", beforeUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [enabled]);

  return {
    isOpen: destination !== null,
    onBack: enabled ? () => setDestination("back") : undefined,
    cancel: () => setDestination(null),
    confirm: () => {
      setDestination(null);
      if (destination === "back") router.back();
      else if (destination) router.push(destination as Route);
    },
  };
}
