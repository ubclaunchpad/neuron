"use client";

import { ChevronLeft, ChevronRight, X } from "lucide-react";
import * as React from "react";

import { Button } from "@/components/ui/button";
import { SimpleTooltip } from "@/components/ui/tooltip";
import { UserList, type UserListItem } from "@/components/users/user-list";
import { cn } from "@/lib/utils";
import { usePageAside } from "./page-layout";

// The header stays pinned. Only the body scrolls, so the divider follows
// the scroll position without tracking layout measurements.
const AsideContext = React.createContext<{
  isScrolled: boolean;
  setIsScrolled: (value: boolean) => void;
} | null>(null);
function AsideContainer({
  className,
  children,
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
      >
        {children}
      </div>
    </AsideContext.Provider>
  );
}

function AsideNavigation({
  ids,
  selected,
  onSelect,
  itemLabel,
}: {
  ids: readonly string[];
  selected: string;
  onSelect: (id: string) => void;
  itemLabel?: string;
}) {
  const index = ids.indexOf(selected);
  if (index < 0) return null;
  return (
    <>
      {[-1, 1].map((offset) => {
        const id = ids[index + offset];
        const label = [offset < 0 ? "Previous" : "Next", itemLabel]
          .filter(Boolean)
          .join(" ");
        return (
          <SimpleTooltip key={offset} content={label}>
            <Button
              aria-label={label}
              variant="ghost-muted"
              size="icon-sm"
              disabled={!id}
              onClick={() => id && onSelect(id)}
            >
              {offset < 0 ? <ChevronLeft /> : <ChevronRight />}
            </Button>
          </SimpleTooltip>
        );
      })}
    </>
  );
}

function AsideLoadError({ onRetry }: { onRetry: () => void }) {
  return (
    <AsideContainer>
      <div className="flex justify-end px-4 pt-4">
        <AsideClose />
      </div>
      <div
        role="status"
        className="flex min-h-0 flex-1 flex-col items-center justify-center-safe gap-3 overflow-y-auto px-6 py-4 text-center text-sm"
      >
        <h2 className="font-display font-semibold">Couldn’t load details</h2>
        <p className="text-muted-foreground">
          Check your connection and try again.
        </p>
        <Button variant="outline" onClick={onRetry}>
          Try again
        </Button>
      </div>
    </AsideContainer>
  );
}

function AsideHeader({
  status,
  tools,
  summary,
  nav,
  children,
  hideClose,
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement> & {
  /** A status badge, shown at the leading edge of the toolbar. */
  status?: React.ReactNode;
  tools?: React.ReactNode;
  summary?: React.ReactNode;
  /** Previous/next controls, shown beside the close button. */
  nav?: React.ReactNode;
  hideClose?: boolean;
}) {
  const asideContext = React.useContext(AsideContext);
  const isScrolled = asideContext?.isScrolled ?? false;
  const showToolbar =
    Boolean(status) || Boolean(nav) || Boolean(tools) || !hideClose;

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
    >
      {showToolbar && (
        <div
          data-slot="aside-toolbar"
          className="flex min-h-8 shrink-0 flex-wrap items-center gap-2"
        >
          {status}
          <div className="-mr-2 ml-auto flex items-center gap-0.5">
            {/* Tools and nav may render nothing for this viewer; the divider
                belongs to their group so it disappears with them. */}
            <div className="hidden items-center gap-0.5 has-[button]:flex">
              {tools}
              {nav}
              {!hideClose && (
                <span aria-hidden className="mx-1.5 h-4 w-px bg-border" />
              )}
            </div>
            {!hideClose && <AsideClose />}
          </div>
        </div>
      )}
      <div data-slot="aside-heading" className="flex shrink-0 flex-col gap-1">
        {children}
      </div>
      {summary}
      <div
        aria-hidden
        className={cn(
          "mt-1 h-px shrink-0 bg-border transition-[margin] duration-200",
          isScrolled && "-mx-6",
        )}
      />
    </div>
  );
}

function AsideTitle({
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

function AsideDescription({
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

function AsideClose() {
  const { setOpen } = usePageAside();
  return (
    <Button
      data-slot="aside-close"
      variant="ghost-muted"
      size="icon-sm"
      aria-label="Close aside"
      onClick={() => setOpen(false)}
    >
      <X />
    </Button>
  );
}

function AsideBody({
  className,
  onScroll,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  const asideContext = React.useContext(AsideContext);

  return (
    <div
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

/** A body section: a quiet heading, then its content. */
function AsideSection({
  title,
  count,
  trailing,
  className,
  children,
  ...props
}: Omit<React.HTMLAttributes<HTMLElement>, "title"> & {
  title?: React.ReactNode;
  count?: number;
  /** A small control aligned with the heading, such as Share. */
  trailing?: React.ReactNode;
}) {
  return (
    <section
      data-slot="aside-section"
      className={cn("flex flex-col gap-2", className)}
      {...props}
    >
      {title && (
        <div className="flex items-center gap-2">
          <h3 className="font-display font-semibold text-muted-foreground">
            {title}
          </h3>
          {!!count && (
            <span className="text-muted-foreground tabular-nums">{count}</span>
          )}
          {trailing && (
            <div className="ml-auto flex items-center">{trailing}</div>
          )}
        </div>
      )}
      <div className="flex flex-col gap-3">{children}</div>
    </section>
  );
}

/** Offset the last fact’s bottom padding so the body sets the section gap. */
function AsideFacts({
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

function AsideFact({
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

function AsidePeople({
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
      <h4 className="flex gap-1.5 text-xs font-medium text-muted-foreground">
        {label}
        {users.length > 0 && (
          <span className="tabular-nums">{users.length}</span>
        )}
      </h4>
      <UserList users={users} emptyLabel={emptyLabel} />
    </div>
  );
}

/** A full-width labelled block of prose, used for long free-text fields. */
function AsideNote({ label, text }: { label: string; text?: string | null }) {
  return (
    <div data-slot="aside-note" className="flex flex-col">
      <h4 className="text-xs font-medium text-muted-foreground">{label}</h4>
      <AsideClampedText text={text} emptyLabel="" />
    </div>
  );
}

function AsideClampedText({
  text,
  emptyLabel = "No description",
}: {
  text?: string | null;
  emptyLabel?: string;
}) {
  const [expanded, setExpanded] = React.useState(false);
  const trimmed = text?.trim();
  if (!trimmed) {
    return emptyLabel ? (
      <p className="text-muted-foreground">{emptyLabel}</p>
    ) : null;
  }

  const isLong = trimmed.length > 120;
  return (
    <div
      data-slot="aside-clamped-text"
      className="flex flex-col items-start gap-1.5"
    >
      <p
        className={cn(
          "whitespace-pre-line",
          isLong && !expanded && "line-clamp-2",
        )}
      >
        {trimmed}
      </p>
      {isLong && (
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

export {
  AsideNavigation,
  AsideBody,
  AsideClampedText,
  AsideContainer,
  AsideDescription,
  AsideHeader,
  AsideLoadError,
  AsideFact,
  AsideFacts,
  AsideNote,
  AsidePeople,
  AsideSection,
  AsideTitle,
};
