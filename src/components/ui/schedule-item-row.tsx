"use client";

import type * as React from "react";
import { TypographyRegBold, TypographySmall } from "@/components/ui/typography";
import { formatDuration, formatTime } from "@/lib/date-format";
import { getEntityAccentColor } from "@/lib/entity-accent";
import type { Temporal } from "@/lib/temporal";
import { cn } from "@/lib/utils";

type ScheduleItemRowProps = React.ComponentProps<"div"> & {
  selected?: boolean;
  onOpen?: () => void;
  openLabel?: string;
};

function ScheduleItemRow({
  className,
  selected,
  onOpen,
  openLabel,
  children,
  ...props
}: ScheduleItemRowProps) {
  return (
    <div
      data-slot="schedule-item-row"
      data-selected={selected ? true : undefined}
      className={cn(
        "@container/schedule-row group/schedule-row relative flex w-full min-w-0 flex-wrap items-center gap-3 rounded-xl border bg-card px-4 py-4 text-sm transition-colors duration-100 outline-none",
        onOpen &&
          "has-[button[data-slot=schedule-item-row-overlay]:hover]:bg-accent has-[button[data-slot=schedule-item-row-overlay]:focus-visible]:border-ring has-[button[data-slot=schedule-item-row-overlay]:focus-visible]:ring-[3px] has-[button[data-slot=schedule-item-row-overlay]:focus-visible]:ring-ring/50",
        selected && "border-primary ring-1 ring-primary",
        className,
      )}
      {...props}
    >
      {onOpen && (
        <button
          type="button"
          data-slot="schedule-item-row-overlay"
          aria-label={openLabel}
          aria-pressed={selected}
          className="absolute inset-0 z-0 cursor-pointer rounded-md outline-none"
          onClick={onOpen}
        />
      )}
      {children}
    </div>
  );
}

function ScheduleItemRowBody({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="schedule-item-row-body"
      className={cn(
        "grid min-w-0 flex-1 basis-64 grid-cols-[0.25rem_minmax(0,1fr)] gap-x-3 gap-y-2 @min-[22rem]/schedule-row:flex @min-[22rem]/schedule-row:items-stretch",
        className,
      )}
      {...props}
    />
  );
}

function ScheduleItemRowAccent({
  className,
  seed,
  color,
  style,
  ...props
}: React.ComponentProps<"div"> & {
  seed?: string;
  color?: string;
}) {
  const resolvedColor = color ?? getEntityAccentColor(seed);

  return (
    <div
      data-slot="schedule-item-row-accent"
      aria-hidden="true"
      style={{ backgroundColor: resolvedColor, ...style }}
      className={cn("row-span-2 w-1 shrink-0 self-stretch rounded", className)}
      {...props}
    />
  );
}

type ScheduleItemRowTimeProps = React.ComponentProps<"div"> &
  (
    | {
        startAt: Temporal.Instant;
        endAt: Temporal.Instant;
        timeZone?: string;
        primary?: never;
        secondary?: never;
      }
    | {
        startAt?: never;
        endAt?: never;
        timeZone?: never;
        primary: React.ReactNode;
        secondary?: React.ReactNode;
      }
  );

function ScheduleItemRowTime({
  className,
  startAt,
  endAt,
  timeZone,
  primary,
  secondary,
  ...props
}: ScheduleItemRowTimeProps) {
  const primaryLabel = startAt
    ? formatTime(startAt, timeZone ? { timeZone } : undefined)
    : primary;
  const secondaryLabel =
    startAt && endAt ? formatDuration(startAt, endAt) : secondary;

  return (
    <div
      data-slot="schedule-item-row-time"
      className={cn(
        "col-start-2 flex shrink-0 flex-row items-baseline gap-2 @min-[22rem]/schedule-row:flex-col @min-[22rem]/schedule-row:items-start @min-[22rem]/schedule-row:gap-1",
        className,
      )}
      {...props}
    >
      <TypographyRegBold>{primaryLabel}</TypographyRegBold>
      {secondaryLabel != null && (
        <TypographySmall className="text-muted-foreground">
          {secondaryLabel}
        </TypographySmall>
      )}
    </div>
  );
}

function ScheduleItemRowColumns({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="schedule-item-row-columns"
      className={cn(
        "col-start-2 flex min-w-0 flex-1 flex-col gap-3 @min-[48rem]/schedule-row:flex-row @min-[48rem]/schedule-row:gap-4",
        className,
      )}
      {...props}
    />
  );
}

function ScheduleItemRowContent({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="schedule-item-row-content"
      className={cn(
        "col-start-2 flex min-w-0 flex-1 flex-col gap-1",
        className,
      )}
      {...props}
    />
  );
}

function ScheduleItemRowTitle({
  className,
  size = "default",
  ...props
}: React.ComponentProps<"div"> & { size?: "default" | "lg" }) {
  return (
    <div
      data-slot="schedule-item-row-title"
      className={cn(
        "line-clamp-2 w-full leading-snug font-medium [overflow-wrap:anywhere]",
        size === "lg" ? "text-base" : "text-sm",
        className,
      )}
      {...props}
    />
  );
}

function ScheduleItemRowDescription({
  className,
  ...props
}: React.ComponentProps<"p">) {
  return (
    <p
      data-slot="schedule-item-row-description"
      className={cn(
        "line-clamp-1 text-left text-xs leading-normal font-normal text-muted-foreground",
        className,
      )}
      {...props}
    />
  );
}

// Sits above the clickable row overlay (z-10) with pointer-events-none so
// decorative badges/icons pass clicks through; only links and buttons capture
// pointer events. Extend this selector if other interactive roles are added.
function ScheduleItemRowActions({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="schedule-item-row-actions"
      className={cn(
        "pointer-events-none relative z-10 ml-auto flex max-w-full flex-wrap items-center justify-end gap-2 empty:hidden [&_a]:pointer-events-auto [&_button]:pointer-events-auto [&_[role=button]]:pointer-events-auto",
        className,
      )}
      {...props}
    />
  );
}

export {
  ScheduleItemRow,
  ScheduleItemRowAccent,
  ScheduleItemRowActions,
  ScheduleItemRowBody,
  ScheduleItemRowColumns,
  ScheduleItemRowContent,
  ScheduleItemRowDescription,
  ScheduleItemRowTime,
  ScheduleItemRowTitle,
};
