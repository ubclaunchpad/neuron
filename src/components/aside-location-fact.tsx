"use client";

import { ArrowUpRight, Check, Copy, Navigation } from "lucide-react";
import { toast } from "sonner";
import { useClipboard } from "@/hooks/use-clipboard";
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

export function meetingUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url : null;
  } catch {
    return null;
  }
}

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
  const { copied, copy } = useClipboard(1000);
  const title = copied ? "Copied" : label;

  return (
    <>
      <span role="status" className="sr-only">
        {copied ? "Copied" : ""}
      </span>
      <SimpleTooltip content={title}>
        <Button
          variant="ghost-muted"
          size="icon-sm"
          aria-label={title}
          onClick={async () => {
            const result = await copy(value);
            if (!result.success) toast.error("Unable to copy");
          }}
        >
          {copied ? <Check /> : <Copy />}
        </Button>
      </SimpleTooltip>
    </>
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
  const online = locationType === "MeetingLink";
  const url = online ? meetingUrl(trimmed) : null;
  if (url) {
    const hostname = url.hostname.replace(/^www\./, "");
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
          {!online && <DirectionsMenu address={trimmed} />}
          <CopyIconButton
            value={trimmed}
            label={online ? "Copy location" : "Copy address"}
          />
        </>
      }
    >
      <span className="wrap-break-word">{trimmed}</span>
    </AsideFact>
  );
}
