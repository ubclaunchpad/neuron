"use client";

import { useCallback, useEffect, useRef, useState } from "react";

function copyWithSelection(text: string) {
  const previous = document.activeElement;
  const field = document.createElement("textarea");
  field.value = text;
  field.style.cssText = "position:fixed;left:-99999px";
  document.body.appendChild(field);
  try {
    field.select();
    if (!document.execCommand("copy")) throw new Error("Copy failed");
  } finally {
    field.remove();
    if (previous instanceof HTMLElement)
      previous.focus({ preventScroll: true });
  }
}

export function useClipboard(timeout = 2000) {
  const [copied, setCopied] = useState<string | boolean>(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  const copy = useCallback(
    async (text: string, id?: string) => {
      try {
        if (navigator.clipboard && window.isSecureContext) {
          await navigator.clipboard
            .writeText(text)
            .catch(() => copyWithSelection(text));
        } else {
          copyWithSelection(text);
        }
        setCopied(id ?? true);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => setCopied(false), timeout);
        return { success: true };
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error : new Error("Copy failed"),
        };
      }
    },
    [timeout],
  );

  return { copied, copy };
}
