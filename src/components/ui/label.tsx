"use client";

import type * as React from "react";
import { cn } from "@/lib/utils";

function Label({
  className,
  weight = "medium",
  ...props
}: React.ComponentProps<"label"> & { weight?: "normal" | "medium" }) {
  return (
    <label
      data-slot="label"
      className={cn(
        "flex items-center gap-2 text-sm leading-none select-none group-data-[disabled=true]:pointer-events-none group-data-[disabled=true]:opacity-50 peer-disabled:cursor-not-allowed peer-disabled:opacity-50",
        weight === "normal" ? "font-normal" : "font-medium",
        className,
      )}
      {...props}
    />
  );
}

function LabelRequiredMarker({
  className,
  ...props
}: Omit<React.ComponentProps<"i">, "children">) {
  return (
    <span
      data-slot="label-required-marker"
      className={cn("text-destructive", className)}
      {...props}
    >
      *
    </span>
  );
}

export { Label, LabelRequiredMarker };
