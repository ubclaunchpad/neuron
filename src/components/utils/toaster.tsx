"use client";

import type { CSSProperties } from "react";
import { CircleCheck, CircleX, Info, TriangleAlert } from "lucide-react";
import { Toaster as Sonner, type ToasterProps } from "sonner";

// Sonner styles every toast through CSS variables it defines on the toaster
// element. Remapping them here — inline styles beat Sonner's injected
// stylesheet without specificity fights — puts every variant on the app's
// tokens: one neutral surface, no richColors tinting. Variant meaning is
// carried by the icon alone. Sonner's built-in icons are its own SVGs, so the
// standard lucide set is swapped in at sonner's 16px slot size; lucide strokes
// with `currentColor`, so per-type `classNames` on the toast element color
// just the icon and leave title/text neutral.
const toastTheme = {
  "--border-radius": "var(--radius)",
  "--normal-bg": "var(--popover)",
  "--normal-text": "var(--popover-foreground)",
  "--normal-border": "var(--border)",
} as CSSProperties;

const toastIcons = {
  success: <CircleCheck className="size-4" aria-hidden="true" />,
  warning: <TriangleAlert className="size-4" aria-hidden="true" />,
  error: <CircleX className="size-4" aria-hidden="true" />,
  // Info is a casual notice, not a status condition: its icon stays neutral
  // like the toast text instead of claiming a semantic color.
  info: <Info className="size-4" aria-hidden="true" />,
} satisfies ToasterProps["icons"];

const Toaster = ({ ...props }: ToasterProps) => {
  return (
    <Sonner
      theme="light"
      className="group"
      position="top-center"
      style={toastTheme}
      icons={toastIcons}
      toastOptions={{
        classNames: {
          success: "[&_[data-icon]]:text-success",
          warning: "[&_[data-icon]]:text-warning",
          error: "[&_[data-icon]]:text-destructive",
          info: "[&_[data-icon]]:text-foreground",
        },
      }}
      {...props}
    />
  );
};

export { Toaster };
