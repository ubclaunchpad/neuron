"use client";

import { ArrowUpRight, Check, Copy, Navigation } from "lucide-react";
import { toast } from "sonner";
import * as React from "react";
import { AsideFact } from "./aside";
import { Button } from "@/components/ui/button";
import { SimpleTooltip } from "@/components/ui/tooltip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { AppleMapsIcon, GoogleMapsIcon, WazeIcon } from "./map-app-icons";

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

function meetingProvider(hostname: string) {
  if (/(^|\.)zoom\.(us|com)$/.test(hostname)) return "Zoom";
  if (hostname === "meet.google.com") return "Google Meet";
  if (hostname === "teams.microsoft.com" || hostname === "teams.live.com")
    return "Microsoft Teams";
  if (/(^|\.)webex\.com$/.test(hostname)) return "Webex";
  return "Online meeting";
}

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
              setCopied(true);
              if (timeoutRef.current) clearTimeout(timeoutRef.current);
              timeoutRef.current = setTimeout(() => setCopied(false), 1000);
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

export function AsideLocationFact({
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
    const hostname = hostnameOf(trimmed);
    const provider = meetingProvider(hostname);
    return (
      <AsideFact
        label="Location"
        trailing={<CopyIconButton value={trimmed} label="Copy meeting link" />}
      >
        <a
          href={trimmed}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Join ${provider} at ${hostname} (opens in a new tab)`}
          className="group/meeting block w-fit max-w-full rounded-sm focus-visible:outline-2 focus-visible:outline-ring"
        >
          <span className="flex items-center gap-1">
            <span className="truncate underline-offset-4 group-hover/meeting:underline group-focus-visible/meeting:underline">
              {provider}
            </span>
            <ArrowUpRight
              aria-hidden
              className="size-3.5 shrink-0 transition-opacity [@media(hover:hover)]:opacity-0 group-hover/meeting:opacity-100 group-focus-visible/meeting:opacity-100"
            />
          </span>
          <span className="block truncate font-normal text-muted-foreground">
            {hostname}
          </span>
        </a>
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
