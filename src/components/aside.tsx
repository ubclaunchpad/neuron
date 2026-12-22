"use client";

import { ChevronLeft, ChevronRight, X } from "lucide-react";
import * as React from "react";

import { Skeleton } from "./ui/skeleton";
import { Button } from "@/components/ui/button";
import { SimpleTooltip } from "@/components/ui/tooltip";
import { UserList, type UserListItem } from "@/components/users/user-list";
import { cn } from "@/lib/utils";
import { DetailPanelClose } from "./ui/detail-panel";

// The header stays pinned. Only the body scrolls, so the divider follows
// the scroll position without tracking layout measurements.
const AsideContext = React.createContext<{
  isScrolled: boolean;
  setIsScrolled: (value: boolean) => void;
} | null>(null);

export function Aside({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  const [isScrolled, setIsScrolled] = React.useState(false);
  return (
    <AsideContext.Provider value={{ isScrolled, setIsScrolled }}>
      <div
        data-slot="aside-container"
        className={cn(
          "flex h-full min-h-0 flex-col bg-background [overflow-wrap:anywhere]",
          className,
        )}
        {...props}
      />
    </AsideContext.Provider>
  );
}

export function AsideNavigation({
  ids,
  selected,
  onSelect,
  itemLabel = "",
}: {
  ids: readonly string[];
  selected: string;
  onSelect: (id: string) => void;
  itemLabel?: string;
}) {
  const index = ids.indexOf(selected);
  return (
    <>
      {[-1, 1].map((offset) => {
        const id = index < 0 ? undefined : ids[index + offset];
        const label =
          `${offset < 0 ? "Previous" : "Next"} ${itemLabel}`.trimEnd();
        return (
          <SimpleTooltip key={offset} content={label}>
            <Button
              data-aside-nav={offset}
              aria-label={label}
              variant="ghost-muted"
              size="icon-sm"
              disabled={!id}
              onClick={() => {
                if (!id) return;
                onSelect(id);
              }}
            >
              {offset < 0 ? <ChevronLeft /> : <ChevronRight />}
            </Button>
          </SimpleTooltip>
        );
      })}
    </>
  );
}

export function isUnavailable(code?: string) {
  return code === "NOT_FOUND" || code === "FORBIDDEN" || code === "BAD_REQUEST";
}

export function AsideError({ onRetry }: { onRetry?: () => void }) {
  return (
    <div
      role="status"
      className="flex min-h-0 flex-1 flex-col items-center justify-center-safe gap-3 overflow-y-auto px-6 py-4 text-center text-sm"
    >
      <h2 className="font-display font-semibold">
        {onRetry ? "Couldn’t load details" : "This item is no longer available"}
      </h2>
      <p className="text-muted-foreground">
        {onRetry
          ? "Check your connection and try again."
          : "It may have been removed or your access may have changed."}
      </p>
      {onRetry && (
        <Button variant="outline" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}

export function AsideHeader({
  className,
  ...props
}: React.ComponentProps<"div">) {
  const isScrolled = React.useContext(AsideContext)?.isScrolled ?? false;
  return (
    <div
      data-slot="aside-header"
      data-scrolled={isScrolled}
      className={cn(
        "@container relative z-10 flex max-h-[65dvh] shrink-0 flex-col gap-3 overflow-y-auto bg-background px-6 pt-4 transition-shadow duration-150",
        isScrolled && "shadow-bottom",
        className,
      )}
      {...props}
    />
  );
}

export function AsideControls({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="aside-toolbar"
      className={cn(
        "flex min-h-8 shrink-0 flex-wrap items-center gap-2",
        className,
      )}
      {...props}
    />
  );
}

export function AsideActions({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="aside-actions"
      className={cn("-mr-2 ml-auto flex items-center gap-0.5", className)}
      {...props}
    />
  );
}

export function AsideControlGroup({
  className,
  children,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="aside-control-group"
      className={cn(
        "hidden items-center gap-0.5 has-[button,a,[role=button]]:flex",
        className,
      )}
      {...props}
    >
      {children}
      <span aria-hidden className="mx-1.5 h-4 w-px bg-border" />
    </div>
  );
}

export function AsideHeading({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="aside-heading"
      className={cn("flex shrink-0 flex-col gap-1", className)}
      {...props}
    />
  );
}

export function AsideDivider({
  className,
  ...props
}: React.ComponentProps<"div">) {
  const isScrolled = React.useContext(AsideContext)?.isScrolled ?? false;
  return (
    <div
      aria-hidden
      data-slot="aside-divider"
      className={cn(
        "mt-1 h-px shrink-0 bg-border transition-[margin] duration-200",
        isScrolled && "-mx-6",
        className,
      )}
      {...props}
    />
  );
}

export function AsideTitle({
  className,
  ...props
}: React.HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h2
      data-slot="aside-title"
      className={cn(
        "font-display text-lg leading-7 font-semibold tracking-tight text-balance",
        className,
      )}
      {...props}
    />
  );
}

export function AsideDescription({
  className,
  ...props
}: React.HTMLAttributes<HTMLParagraphElement>) {
  return (
    <p
      data-slot="aside-description"
      className={cn("text-sm text-muted-foreground", className)}
      {...props}
    />
  );
}

export function AsideClose() {
  return (
    <DetailPanelClose
      render={<Button variant="ghost-muted" size="icon-sm" />}
      data-slot="aside-close"
      aria-label="Close aside"
    >
      <X />
    </DetailPanelClose>
  );
}

export function AsideBody({
  className,
  onScroll,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  const asideContext = React.useContext(AsideContext);

  return (
    <div
      ref={(node) => {
        if (node) asideContext?.setIsScrolled(node.scrollTop > 0);
      }}
      data-slot="aside-body"
      className={cn(
        "flex min-h-0 flex-1 flex-col gap-8 overflow-y-auto overscroll-contain px-6 pt-4 pb-8 text-sm",
        className,
      )}
      onScroll={(event) => {
        asideContext?.setIsScrolled(event.currentTarget.scrollTop > 0);
        onScroll?.(event);
      }}
      {...props}
    />
  );
}

export function AsideSection({
  className,
  ...props
}: React.ComponentProps<"section">) {
  return (
    <section
      data-slot="aside-section"
      className={cn("flex flex-col gap-2", className)}
      {...props}
    />
  );
}

export function AsideSectionHeader({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="aside-section-header"
      className={cn("flex items-center gap-2", className)}
      {...props}
    />
  );
}

export function AsideSectionTitle({
  className,
  ...props
}: React.ComponentProps<"h3">) {
  return (
    <h3
      data-slot="aside-section-title"
      className={cn(
        "font-display font-semibold text-muted-foreground",
        className,
      )}
      {...props}
    />
  );
}

export function AsideSectionCount({
  className,
  ...props
}: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="aside-section-count"
      className={cn("text-muted-foreground tabular-nums", className)}
      {...props}
    />
  );
}

export function AsideSectionActions({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="aside-section-actions"
      className={cn("ml-auto flex items-center", className)}
      {...props}
    />
  );
}

export function AsideSectionContent({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="aside-section-content"
      className={cn("flex flex-col gap-3", className)}
      {...props}
    />
  );
}

/** Offset the last fact’s bottom padding so the body sets the section gap. */
export function AsideFacts({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      data-slot="aside-facts"
      className={cn("-mb-2 flex flex-col gap-1", className)}
      {...props}
    />
  );
}

export function AsideFact({
  label,
  detail,
  trailing,
  children,
}: {
  label: string;
  detail?: React.ReactNode;
  /** Compact icon buttons that act on the fact, such as Copy. */
  trailing?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div data-slot="aside-fact" className="flex min-h-9 gap-3">
      <span className="w-24 shrink-0 py-2 text-muted-foreground">{label}</span>
      <div className="min-w-0 flex-1 py-2">
        <div className="leading-5 font-medium">{children}</div>
        {detail && (
          <div className="leading-5 text-muted-foreground">{detail}</div>
        )}
      </div>
      {trailing && (
        <div className="-mr-2 flex shrink-0 items-center self-start">
          {trailing}
        </div>
      )}
    </div>
  );
}

export function AsidePeople({
  label,
  users,
  emptyLabel,
}: {
  label: string;
  users: UserListItem[];
  emptyLabel: string;
}) {
  return (
    <div data-slot="aside-people" className="flex flex-col gap-2">
      <h5 className="flex gap-1.5 text-xs font-medium text-muted-foreground">
        {label}
        {users.length > 0 && (
          <span className="tabular-nums">{users.length}</span>
        )}
      </h5>
      <UserList users={users} emptyLabel={emptyLabel} />
    </div>
  );
}

/** A full-width labelled block of prose, used for long free-text fields. */
export function AsideNote({
  label,
  text,
}: {
  label: string;
  text?: string | null;
}) {
  if (!text?.trim()) return null;
  return (
    <div data-slot="aside-note" className="flex flex-col">
      <h4 className="text-xs font-medium text-muted-foreground">{label}</h4>
      <AsideClampedText text={text} emptyLabel="" />
    </div>
  );
}

export function AsideClampedText({
  text,
  emptyLabel = "No description",
}: {
  text?: string | null;
  emptyLabel?: string;
}) {
  const [expanded, setExpanded] = React.useState(false);
  const trimmed = text?.trim();
  const paragraph = React.useRef<HTMLParagraphElement>(null);
  const [overflows, setOverflows] = React.useState(false);
  React.useLayoutEffect(() => {
    const node = paragraph.current;
    if (!node) return;
    const observer = new ResizeObserver(() => {
      const lineHeight = parseFloat(getComputedStyle(node).lineHeight);
      setOverflows(node.scrollHeight > Math.ceil(2 * lineHeight));
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [trimmed]);
  if (!trimmed) {
    return emptyLabel ? (
      <p className="text-muted-foreground">{emptyLabel}</p>
    ) : null;
  }

  return (
    <div
      data-slot="aside-clamped-text"
      className="flex flex-col items-start gap-1.5"
    >
      <p
        ref={paragraph}
        className={cn(
          "w-full whitespace-pre-line",
          !expanded && "line-clamp-2",
        )}
      >
        {trimmed}
      </p>
      {overflows && (
        <Button
          type="button"
          variant="link-primary"
          aria-expanded={expanded}
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? "Show less" : "Show more"}
        </Button>
      )}
    </div>
  );
}

export function AsideSkeletonStatus() {
  return <Skeleton className="h-5 w-20" />;
}

export function AsideSkeletonHeading() {
  return (
    <>
      <Skeleton className="h-7 w-3/5" />
      <Skeleton className="h-5 w-1/3" />
    </>
  );
}

export function AsideSkeletonBody() {
  return (
    <>
      {[3, 2].map((rows, section) => (
        <div key={section} className="flex flex-col gap-3" aria-hidden>
          <Skeleton className="h-4 w-16" />
          {Array.from({ length: rows }, (_, i) => (
            <div key={i} className="flex items-center gap-4">
              <Skeleton className="h-4 w-30 shrink-0" />
              <Skeleton className="h-4 w-1/2" />
            </div>
          ))}
        </div>
      ))}
    </>
  );
}

export function SkeletonAside() {
  return (
    <Aside aria-busy>
      <AsideHeader>
        <AsideControls>
          <AsideSkeletonStatus />
          <AsideActions>
            <AsideClose />
          </AsideActions>
        </AsideControls>
        <AsideHeading>
          <AsideSkeletonHeading />
        </AsideHeading>
        <AsideDivider />
      </AsideHeader>
      <AsideBody>
        <AsideSkeletonBody />
      </AsideBody>
    </Aside>
  );
}
