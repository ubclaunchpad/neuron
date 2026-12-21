import type * as React from "react";
import { Check, X } from "lucide-react";
import { cn } from "@/lib/utils";

const stateLabels = {
  done: "Done",
  current: "Now",
  next: "Next",
  stopped: "Stopped",
};

type TimelineState = keyof typeof stateLabels;

function Timeline({ className, ...props }: React.ComponentProps<"ol">) {
  return (
    <ol
      data-slot="timeline"
      className={cn("flex flex-col", className)}
      {...props}
    />
  );
}

function TimelineItem({
  state,
  className,
  children,
  ...props
}: React.ComponentProps<"li"> & { state: TimelineState }) {
  return (
    <li
      data-slot="timeline-item"
      data-state={state}
      aria-current={state === "current" ? "step" : undefined}
      className={cn("group/timeline-item flex gap-3", className)}
      {...props}
    >
      <span className="sr-only">{stateLabels[state]}: </span>
      {children}
    </li>
  );
}

function TimelineIndicator({
  className,
  children,
  ...props
}: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="timeline-indicator"
      aria-hidden
      className={cn(
        "flex size-6 shrink-0 items-center justify-center rounded-full border bg-background text-xs font-semibold text-muted-foreground",
        "group-data-[state=done]/timeline-item:border-primary group-data-[state=done]/timeline-item:bg-primary group-data-[state=done]/timeline-item:text-primary-foreground",
        "group-data-[state=current]/timeline-item:border-2 group-data-[state=current]/timeline-item:border-primary group-data-[state=current]/timeline-item:text-primary",
        "group-data-[state=stopped]/timeline-item:bg-muted",
        className,
      )}
      {...props}
    >
      {children ?? (
        <>
          <Check className="hidden size-3.5 group-data-[state=done]/timeline-item:block" />
          <X className="hidden size-3.5 group-data-[state=stopped]/timeline-item:block" />
        </>
      )}
    </span>
  );
}

function TimelineSeparator({
  className,
  ...props
}: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="timeline-separator"
      aria-hidden
      className={cn(
        "my-1 w-px flex-1 bg-border group-last/timeline-item:hidden",
        className,
      )}
      {...props}
    />
  );
}

function TimelineRail({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="timeline-rail"
      className={cn("flex flex-col items-center", className)}
      {...props}
    />
  );
}

function TimelineContent({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="timeline-content"
      className={cn(
        "flex min-w-0 flex-1 flex-col gap-2 pb-5 group-last/timeline-item:pb-0",
        className,
      )}
      {...props}
    />
  );
}

function TimelineTitle({ className, ...props }: React.ComponentProps<"p">) {
  return (
    <p
      data-slot="timeline-title"
      className={cn(
        "mt-0.5 font-medium group-data-[state=stopped]/timeline-item:text-muted-foreground",
        className,
      )}
      {...props}
    />
  );
}

function TimelineDescription({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="timeline-description"
      className={cn("text-muted-foreground", className)}
      {...props}
    />
  );
}

export {
  Timeline,
  TimelineItem,
  TimelineRail,
  TimelineIndicator,
  TimelineSeparator,
  TimelineContent,
  TimelineTitle,
  TimelineDescription,
  type TimelineState,
};
