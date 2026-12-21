"use client";

import {
  ArrowUpRight,
  Check,
  Copy,
  ChevronLeft,
  ChevronRight,
  Navigation,
  X,
} from "lucide-react";
import { toast } from "sonner";
import * as React from "react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SimpleTooltip } from "@/components/ui/tooltip";
import { UserList, type UserListItem } from "@/components/users/user-list";
import { cn } from "@/lib/utils";
import {
  AppleMapsIcon,
  GoogleMapsIcon,
  OpenStreetMapIcon,
  WazeIcon,
} from "./map-app-icons";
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
}: {
  ids: readonly string[];
  selected: string;
  onSelect: (id: string) => void;
}) {
  const index = ids.indexOf(selected);
  if (index < 0) return null;
  return (
    <>
      {[-1, 1].map((offset) => {
        const id = ids[index + offset];
        const label = offset < 0 ? "Previous" : "Next";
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
      <AsideHeader>
        <AsideTitle>Unable to load details</AsideTitle>
        <AsideDescription>
          Something went wrong while loading this item.
        </AsideDescription>
      </AsideHeader>
      <AsideBody>
        <AsideSection>
          <div>
            <Button variant="outline" onClick={onRetry}>
              Try again
            </Button>
          </div>
        </AsideSection>
      </AsideBody>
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

function AsideClose({
  className,
  ...props
}: Omit<React.ComponentProps<typeof Button>, "onClick">) {
  const { setOpen } = usePageAside();
  return (
    <Button
      data-slot="aside-close"
      variant="ghost-muted"
      size="icon-sm"
      className={cn("shrink-0", className)}
      aria-label="Close aside"
      onClick={() => setOpen(false)}
      {...props}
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
        "flex min-h-0 flex-1 flex-col gap-10 overflow-y-auto overscroll-contain px-6 pt-4 pb-8 text-sm",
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
      className={cn("flex flex-col gap-3", className)}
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
      {children}
    </section>
  );
}

/** Fact rows include 8px of vertical padding. Keep section gaps at 40px. */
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
  label?: string;
  users: UserListItem[];
  emptyLabel: string;
}) {
  if (!label) return <UserList users={users} emptyLabel={emptyLabel} />;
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
    <div data-slot="aside-note" className="flex flex-col gap-1">
      <h4 className="text-xs font-medium text-muted-foreground">{label}</h4>
      <AsideClampedText text={text} emptyLabel="" />
    </div>
  );
}

const isWebUrl = (value: string) => /^https?:\/\//i.test(value);

const displayUrl = (url: string) =>
  url.replace(/^https?:\/\//i, "").replace(/\/$/, "");

const hostnameOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return displayUrl(url);
  }
};

const mapApps = (address: string) => {
  const q = encodeURIComponent(address);
  return [
    {
      name: "Google Maps",
      icon: GoogleMapsIcon,
      href: `https://www.google.com/maps/dir/?api=1&destination=${q}`,
    },
    {
      name: "Apple Maps",
      icon: AppleMapsIcon,
      href: `https://maps.apple.com/?daddr=${q}`,
    },
    {
      name: "Waze",
      icon: WazeIcon,
      href: `https://waze.com/ul?q=${q}&navigate=yes`,
    },
    {
      name: "OpenStreetMap",
      icon: OpenStreetMapIcon,
      href: `https://www.openstreetmap.org/directions?to=${q}`,
    },
  ];
};

function CopyIconButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = React.useState(false);
  const timeoutRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  React.useEffect(() => {
    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
  }, []);

  return (
    <SimpleTooltip content={copied ? "Copied" : label}>
      <Button
        variant="ghost-muted"
        size="icon-sm"
        aria-label={copied ? "Copied" : label}
        onClick={() => {
          const clipboard = navigator.clipboard;
          if (!clipboard) {
            toast.error("Clipboard unavailable");
            return;
          }
          void clipboard
            .writeText(value)
            .then(() => {
              toast.success("Copied to clipboard");
              setCopied(true);
              if (timeoutRef.current) clearTimeout(timeoutRef.current);
              timeoutRef.current = setTimeout(() => setCopied(false), 1500);
            })
            .catch(() => toast.error("Unable to copy"));
        }}
      >
        {copied ? <Check /> : <Copy />}
      </Button>
    </SimpleTooltip>
  );
}

function DirectionsMenu({ address }: { address: string }) {
  return (
    <DropdownMenu modal={false}>
      <SimpleTooltip content="Directions">
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost-muted"
              size="icon-sm"
              aria-label="Directions"
            />
          }
        >
          <Navigation />
        </DropdownMenuTrigger>
      </SimpleTooltip>
      <DropdownMenuContent align="end" className="w-auto min-w-40">
        {mapApps(address).map(({ name, icon: Icon, href }) => (
          <DropdownMenuItem
            key={name}
            render={<a href={href} target="_blank" rel="noopener noreferrer" />}
          >
            <Icon className="text-muted-foreground" />
            {name}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function AsideLocationFact({
  location,
  locationType,
}: {
  location?: string | null;
  locationType?: string | null;
}) {
  const trimmed = location?.trim();

  if (!trimmed) {
    return (
      <AsideFact label="Location" detail="Location to be confirmed">
        No location set
      </AsideFact>
    );
  }

  // Only http(s) links are rendered as hrefs; anything else stays plain text.
  if (locationType === "MeetingLink" && isWebUrl(trimmed)) {
    return (
      <AsideFact
        label="Location"
        detail={
          <SimpleTooltip content={trimmed}>
            <span className="block truncate">{hostnameOf(trimmed)}</span>
          </SimpleTooltip>
        }
        trailing={
          <>
            <SimpleTooltip content="Join online class">
              <Button
                variant="ghost-muted"
                size="icon-sm"
                aria-label="Join online class"
                render={
                  <a href={trimmed} target="_blank" rel="noopener noreferrer" />
                }
              >
                <ArrowUpRight />
              </Button>
            </SimpleTooltip>
            <CopyIconButton value={trimmed} label="Copy meeting link" />
          </>
        }
      >
        Online
      </AsideFact>
    );
  }

  return (
    <AsideFact
      label="Location"
      trailing={
        <>
          {locationType !== "MeetingLink" && (
            <DirectionsMenu address={trimmed} />
          )}
          <CopyIconButton
            value={trimmed}
            label={
              locationType === "MeetingLink" ? "Copy location" : "Copy address"
            }
          />
        </>
      }
    >
      <SimpleTooltip content={trimmed}>
        <span className="line-clamp-2 wrap-break-word">{trimmed}</span>
      </SimpleTooltip>
    </AsideFact>
  );
}

function AsideClampedText({
  text,
  emptyLabel = "No description",
  maxChars = 120,
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement> & {
  text?: string | null;
  emptyLabel?: string;
  maxChars?: number;
}) {
  const [expanded, setExpanded] = React.useState(false);
  const trimmed = text?.trim();
  if (!trimmed) {
    return emptyLabel ? (
      <p className="text-muted-foreground">{emptyLabel}</p>
    ) : null;
  }

  const isLong = trimmed.length > maxChars;
  return (
    <div
      data-slot="aside-clamped-text"
      className={cn("flex flex-col items-start gap-1.5", className)}
      {...props}
    >
      <p
        className={cn(
          "leading-6 whitespace-pre-line",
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
  AsideClose,
  AsideContainer,
  AsideDescription,
  AsideHeader,
  AsideLoadError,
  AsideFact,
  AsideFacts,
  AsideLocationFact,
  AsideNote,
  AsidePeople,
  AsideSection,
  AsideTitle,
};
