"use client";

import {
  Check,
  Copy,
  Link2,
  MapPin,
  Navigation,
  Video,
  X,
  type LucideIcon,
} from "lucide-react";
import * as React from "react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SimpleTooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { usePageAside } from "./page-layout";
import { TypographyTitle } from "./ui/typography";

const AsideContext = React.createContext<{
  isScrolled: boolean;
  setIsScrolled: (scrolled: boolean) => void;
} | null>(null);

function AsideContainer({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  const [isScrolled, setIsScrolled] = React.useState(false);
  const context = React.useMemo(
    () => ({ isScrolled, setIsScrolled }),
    [isScrolled],
  );

  return (
    <AsideContext.Provider value={context}>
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

function AsideLoadError({ onRetry }: { onRetry: () => void }) {
  return (
    <AsideContainer>
      <AsideHeader>
        <AsideTitle>Unable to load details</AsideTitle>
      </AsideHeader>
      <AsideBody>
        <Button variant="outline" onClick={onRetry}>
          Try again
        </Button>
      </AsideBody>
    </AsideContainer>
  );
}

function AsideHeader({
  status,
  actions,
  children,
  hideClose,
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement> & {
  status?: React.ReactNode;
  actions?: React.ReactNode;
  hideClose?: boolean;
}) {
  const asideContext = React.useContext(AsideContext);
  const isScrolled = asideContext?.isScrolled ?? false;
  const showToolbar = Boolean(status) || Boolean(actions) || !hideClose;

  return (
    <div
      data-slot="aside-header"
      data-scrolled={isScrolled}
      className={cn(
        "relative z-10 shrink-0 bg-background px-5 py-5 transition-shadow duration-150 after:pointer-events-none after:absolute after:right-5 after:bottom-0 after:left-5 after:h-px after:bg-border after:transition-[left,right] after:duration-150",
        isScrolled && "shadow-bottom after:inset-x-0",
        className,
      )}
      {...props}
    >
      {showToolbar && (
        <div
          data-slot="aside-toolbar"
          className="mb-3 flex flex-wrap items-center justify-between gap-2"
        >
          {status}
          <div className="ml-auto flex items-center gap-2">
            <div
              className={cn(
                "flex flex-wrap items-center gap-0.5 empty:hidden",
                !hideClose && "border-r pr-2",
              )}
            >
              {actions}
            </div>
            {!hideClose && <AsideClose />}
          </div>
        </div>
      )}
      <div
        data-slot="aside-heading"
        className="max-h-[35dvh] space-y-1.5 overflow-y-auto"
      >
        {children}
      </div>
    </div>
  );
}

function AsideTitle({
  className,
  ...props
}: React.HTMLAttributes<HTMLHeadingElement>) {
  return (
    <TypographyTitle
      data-slot="aside-title"
      className={cn("inline-block", className)}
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
      className={cn("text-muted-foreground", className)}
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
        "min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-5 pt-5 pb-8",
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

function AsideSection({
  className,
  ...props
}: React.HTMLAttributes<HTMLElement>) {
  return (
    <section
      data-slot="aside-section"
      className={cn("flex flex-col gap-4", className)}
      {...props}
    />
  );
}

function AsideSectionHeader({
  className,
  ...props
}: React.HTMLAttributes<HTMLElement>) {
  return (
    <div
      data-slot="aside-section-header"
      className={cn("flex flex-col gap-2", className)}
      {...props}
    />
  );
}

function AsideSectionTitle({ ...props }: React.HTMLAttributes<HTMLElement>) {
  return <TypographyTitle data-slot="aside-section-title" {...props} />;
}

function AsideSectionContent({
  className,
  ...props
}: React.HTMLAttributes<HTMLElement>) {
  return (
    <div
      data-slot="aside-section-content"
      className={cn("space-y-3", className)}
      {...props}
    />
  );
}

function AsideField({
  className,
  inline = true,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement> & {
  inline?: boolean;
}) {
  return (
    <div
      data-slot="aside-field"
      data-inline={inline}
      className={cn(
        "grid gap-x-3 gap-y-1.5",
        inline
          ? "[grid-template-columns:min(36%,7.5rem)_minmax(0,1fr)]"
          : "grid-cols-1",
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}

function AsideFieldLabel({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <h3
      data-slot="aside-field-label"
      className={cn("self-start text-sm text-muted-foreground", className)}
      {...props}
    />
  );
}

function AsideFieldContent({
  className,
  full = false,
  ...props
}: React.HTMLAttributes<HTMLDivElement> & { full?: boolean }) {
  return (
    <div
      data-slot="aside-field-content"
      data-full={full}
      className={cn(
        "flex min-w-0 flex-col justify-center gap-1",
        full && "col-span-2",
        className,
      )}
      {...props}
    />
  );
}

function AsideSectionLabel({
  className,
  count,
  children,
  ...props
}: React.HTMLAttributes<HTMLHeadingElement> & { count?: number }) {
  return (
    <h3
      data-slot="aside-section-label"
      className={cn(
        "flex items-center gap-2 text-sm font-medium text-muted-foreground",
        className,
      )}
      {...props}
    >
      {children}
      {!!count && (
        <span className="rounded-full bg-muted px-1.5 text-xs tabular-nums">
          {count}
        </span>
      )}
    </h3>
  );
}

function AsideListField({
  label,
  meta,
  trailing,
  className,
  children,
  ...props
}: Omit<React.HTMLAttributes<HTMLDivElement>, "children"> & {
  label: React.ReactNode;
  meta?: React.ReactNode;
  trailing?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div
      data-slot="aside-list-field"
      className={cn(
        "-mx-2.5 space-y-2 rounded-lg px-2.5 py-2 outline-none",
        className,
      )}
      {...props}
    >
      <div className="flex min-h-6 items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <AsideFieldLabel className="self-auto">{label}</AsideFieldLabel>
          {meta}
        </div>
        {trailing}
      </div>
      {children}
    </div>
  );
}

function AsideDetailRow({
  icon: Icon,
  label,
  trailing,
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement> & {
  icon: LucideIcon;
  label: string;
  trailing?: React.ReactNode;
}) {
  return (
    <div
      data-slot="aside-detail-row"
      className={cn("flex items-start gap-3", className)}
      {...props}
    >
      <span className="flex h-6 shrink-0 items-center">
        <Icon aria-hidden className="size-4 text-muted-foreground" />
      </span>
      <span className="sr-only">{label}: </span>
      <div className="min-w-0 flex-1 leading-6">{children}</div>
      {trailing && (
        <div className="-mr-2 flex shrink-0 items-center self-center">
          {trailing}
        </div>
      )}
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
      href: `https://www.google.com/maps/dir/?api=1&destination=${q}`,
    },
    { name: "Apple Maps", href: `https://maps.apple.com/?daddr=${q}` },
    { name: "Waze", href: `https://waze.com/ul?q=${q}&navigate=yes` },
    {
      name: "OpenStreetMap",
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
          if (!clipboard) return;
          void clipboard
            .writeText(value)
            .then(() => {
              setCopied(true);
              if (timeoutRef.current) clearTimeout(timeoutRef.current);
              timeoutRef.current = setTimeout(() => setCopied(false), 1500);
            })
            .catch(() => {});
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
        {mapApps(address).map(({ name, href }) => (
          <DropdownMenuItem
            key={name}
            render={<a href={href} target="_blank" rel="noopener noreferrer" />}
          >
            {name}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function AsideLocationRow({
  location,
  locationType,
}: {
  location?: string | null;
  locationType?: string | null;
}) {
  const trimmed = location?.trim();

  if (!trimmed) {
    return (
      <AsideDetailRow icon={MapPin} label="Location">
        <span className="text-muted-foreground">No location set</span>
      </AsideDetailRow>
    );
  }

  // Only http(s) links are rendered as hrefs; anything else stays plain text.
  if (locationType === "MeetingLink" && isWebUrl(trimmed)) {
    return (
      <AsideDetailRow
        icon={Link2}
        label="Location"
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
                <Video />
              </Button>
            </SimpleTooltip>
            <CopyIconButton value={trimmed} label="Copy meeting link" />
          </>
        }
      >
        <span className="block leading-6">Online class</span>
        <SimpleTooltip content={trimmed}>
          <span className="block truncate text-sm text-muted-foreground">
            {hostnameOf(trimmed)}
          </span>
        </SimpleTooltip>
      </AsideDetailRow>
    );
  }

  return (
    <AsideDetailRow
      icon={MapPin}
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
    </AsideDetailRow>
  );
}

function AsideClampedText({
  text,
  emptyLabel = "No description",
  maxChars = 220,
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
    return <p className="text-muted-foreground">{emptyLabel}</p>;
  }

  const isLong = trimmed.length > maxChars;
  return (
    <div
      data-slot="aside-clamped-text"
      className={cn("space-y-1", className)}
      {...props}
    >
      <p className={cn(isLong && !expanded && "line-clamp-4")}>{trimmed}</p>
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

function AsideFooter({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      data-slot="aside-footer"
      className={cn(
        "mx-5 flex flex-wrap items-center justify-end gap-2 border-t py-3 empty:hidden",
        className,
      )}
      {...props}
    />
  );
}

export {
  AsideBody,
  AsideClampedText,
  AsideClose,
  AsideContainer,
  AsideDescription,
  AsideDetailRow,
  AsideField,
  AsideFieldContent,
  AsideFieldLabel,
  AsideFooter,
  AsideHeader,
  AsideListField,
  AsideLoadError,
  AsideLocationRow,
  AsideSection,
  AsideSectionContent,
  AsideSectionHeader,
  AsideSectionLabel,
  AsideSectionTitle,
  AsideTitle,
};
