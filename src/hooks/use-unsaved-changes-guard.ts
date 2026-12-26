"use client";

import { isLoggingOutNow } from "@/lib/auth/logout";
import { registerNavigationGuard } from "@/lib/navigation-guard";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

// The Navigation API is missing from this project's DOM typings.
function getNavigation() {
  const { navigation } = window as Window & {
    navigation?: { currentEntry: { index: number } | null };
  };
  return navigation;
}

export function useUnsavedChangesGuard(
  enabled: boolean,
  { warnOnReload = enabled } = {},
) {
  const router = useRouter();
  const [destination, setDestination] = useState<string | number | null>(null);
  const leaving = useRef(false);

  useEffect(() => {
    if (!warnOnReload) return;
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (!leaving.current && !isLoggingOutNow()) event.preventDefault();
    };
    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, [warnOnReload]);

  useEffect(() => {
    // Settings stays mounted after a confirmed navigation.
    leaving.current = false;
    if (!enabled) return;
    const navigation = getNavigation();
    const editorIndex = navigation?.currentEntry?.index;
    const editorUrl = location.href;
    let pendingDelta: number | null = null;
    const onPopState = (event: PopStateEvent) => {
      if (leaving.current) return;
      // popstate fires after traversal. Keep Next from unmounting the form
      // while we return to the editor, without adding a history entry.
      if (pendingDelta !== null) {
        event.stopImmediatePropagation();
        setDestination(pendingDelta);
        pendingDelta = null;
        return;
      }
      if (location.href === editorUrl) return;
      const index = navigation?.currentEntry?.index;
      const delta =
        index != null && editorIndex != null ? index - editorIndex : -1;
      if (!delta) return;
      event.stopImmediatePropagation();
      pendingDelta = delta;
      history.go(-delta);
    };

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
    const unregister = registerNavigationGuard(onPopState);
    document.addEventListener("click", onClick, true);
    return () => {
      unregister();
      document.removeEventListener("click", onClick, true);
    };
  }, [enabled]);

  return {
    isOpen: destination !== null,
    onBack: enabled ? () => setDestination(-1) : undefined,
    cancel: () => setDestination(null),
    confirm: () => {
      setDestination(null);
      if (typeof destination === "number") {
        leaving.current = true;
        history.go(destination);
      } else if (destination) router.push(destination as Route);
    },
  };
}
