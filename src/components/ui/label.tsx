"use client";

import type * as React from "react";
import { createContext, useContext } from "react";
import { cn } from "@/lib/utils";

const LabelWeightContext = createContext<400 | 500>(500);

export function LabelWeightProvider({
  weight,
  children,
}: {
  weight: 400 | 500;
  children: React.ReactNode;
}) {
  return <LabelWeightContext value={weight}>{children}</LabelWeightContext>;
}

export function useLabelWeight() {
  return useContext(LabelWeightContext);
}

function Label({ className, ...props }: React.ComponentProps<"label">) {
  const weight = useLabelWeight();
  return (
    <label
      data-slot="label"
      className={cn(
        "flex items-center gap-2 text-sm leading-none select-none group-data-[disabled=true]:pointer-events-none group-data-[disabled=true]:opacity-50 peer-disabled:cursor-not-allowed peer-disabled:opacity-50",
        weight === 500 ? "font-medium" : "font-normal",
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
