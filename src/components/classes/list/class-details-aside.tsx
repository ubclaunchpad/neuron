"use client";

import React, { useMemo, useState } from "react";

import {
  AsideBody,
  AsideContainer,
  AsideDescription,
  AsideHeader,
  AsideListField,
  AsideSection,
  AsideTitle,
} from "@/components/aside";
import { useClassesPage } from "@/components/classes/list/class-list-view";
import { Button } from "@/components/primitives/button";
import { Badge } from "@/components/ui/badge";
import { Button as UIButton } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";
import { WithPermission } from "@/components/utils/with-permission";
import {
  formatCompressedDateList,
  formatTimeRange,
  getFrequencyLabel,
  weekdayLabel,
} from "@/lib/schedule-fmt";
import { clientApi } from "@/trpc/client";
import {
  BarChart3,
  Check,
  Copy,
  EditIcon,
  MapPin,
  Navigation,
  Send,
  Video,
  Link2,
  type LucideIcon,
} from "lucide-react";
import { TypographyTitle } from "../../ui/typography";
import { DeleteClassButton } from "../primitives/delete-class-button";
import { PublishClassButton } from "../primitives/publish-class-button";
import { StarClassButton } from "../primitives/star-class-button";
import { UserList } from "@/components/users/user-list";
import { VolunteersField } from "@/components/classes/staffing/volunteers-field";
import { SkeletonAside } from "@/components/ui/skeleton";

export function ClassDetailsAside() {
  const { selectedClassId, closeAside, expandedShiftId } = useClassesPage();

  const { data: classData, isPending: isLoadingClassData } =
    clientApi.class.byId.useQuery(
      { classId: selectedClassId ?? "" },
      {
        enabled: !!selectedClassId,
        meta: { suppressToast: true },
      },
    );

  const scheduleViews = useMemo(() => {
    return (classData?.schedules ?? []).map((s) => ({
      id: s.id,
      time: formatTimeRange(s.localStartTime, s.localEndTime),
      dates:
        s.rule.type === "single"
          ? formatCompressedDateList(s.rule.extraDates)
          : weekdayLabel(s.rule.weekday, "long") + "s",
      frequency: getFrequencyLabel(s.rule),
      instructors: (s.instructors ?? []).map((i) => ({
        fullName: `${i.name} ${i.lastName}`,
        ...i,
      })),
      volunteers: (s.volunteers ?? []).map((v) => ({
        fullName: `${v.name} ${v.lastName}`,
        ...v,
      })),
    }));
  }, [classData?.schedules]);

  if (isLoadingClassData || !classData) {
    return <SkeletonAside />;
  }

  return (
    <AsideContainer key={classData.id}>
      <AsideHeader
        eyebrow={
          <Badge
            variant="colored"
            color={classData.published ? "success" : "muted"}
          >
            {classData.published ? "Published" : "Draft"}
          </Badge>
        }
        actions={
          <>
            {!classData.published && (
              <PublishClassButton
                classId={classData.id}
                published={false}
                variant="ghost"
                size="icon-sm"
                className="text-primary hover:text-primary"
                tooltip="Publish class"
                startIcon={<Send />}
              />
            )}
            <WithPermission
              permissions={{ permission: { classes: ["prefer"] } }}
            >
              <StarClassButton
                classId={classData.id}
                variant="ghost"
                size="icon-sm"
                className="text-muted-foreground"
              />
            </WithPermission>
            <WithPermission
              permissions={{ permission: { classes: ["create"] } }}
            >
              <Button
                variant="ghost"
                size="icon-sm"
                className="text-muted-foreground"
                tooltip="Edit class"
                startIcon={<EditIcon />}
                href={{
                  pathname: "/classes/edit",
                  query: { class: classData.id },
                }}
              >
                Edit
              </Button>
            </WithPermission>
            <DeleteClassButton
              classId={classData.id}
              classLabel={classData.name}
              variant="ghost"
              size="icon-sm"
              tooltip="Delete class"
              className="text-muted-foreground hover:text-destructive"
              onSuccess={() => closeAside()}
            />
          </>
        }
      >
        <AsideTitle>{classData.name}</AsideTitle>
        <AsideDescription>
          {classData.category}
          {classData.subcategory && " · "}
          {classData.subcategory}
        </AsideDescription>
      </AsideHeader>

      <AsideBody>
        <ClassDetails
          location={classData.location}
          locationType={classData.locationType}
          lowerLevel={classData.lowerLevel}
          upperLevel={classData.upperLevel}
        />

        <Separator />

        <AsideSection className="gap-2">
          <SectionLabel>About</SectionLabel>
          <ClampedText text={classData.description} />
        </AsideSection>

        <Separator />

        <AsideSection className="gap-3">
          <SectionLabel count={scheduleViews.length}>Schedule</SectionLabel>
          {scheduleViews.length === 0 && (
            <p className="text-muted-foreground">No schedules yet</p>
          )}
          {scheduleViews.map(
            (
              { id, time, dates, frequency, instructors, volunteers },
              index,
            ) => (
              <React.Fragment key={id}>
                {index > 0 && <Separator className="my-2" />}
                <section className="space-y-1">
                  <div className="mb-2 space-y-0.5">
                    <TypographyTitle className="block">{dates}</TypographyTitle>
                    <p className="text-sm text-muted-foreground">
                      {[frequency, time].filter(Boolean).join(" · ")}
                    </p>
                  </div>

                  <AsideListField
                    label="Instructors"
                    meta={
                      instructors.length > 0 && (
                        <span className="text-sm tabular-nums text-muted-foreground">
                          {instructors.length}
                        </span>
                      )
                    }
                  >
                    <UserList
                      users={instructors}
                      emptyLabel="No instructors assigned"
                    />
                  </AsideListField>

                  <WithPermission
                    permissions={{ permission: { classes: ["update"] } }}
                  >
                    <VolunteersField
                      scheduleId={id}
                      fallbackUsers={volunteers}
                      focusedShiftId={expandedShiftId}
                    />
                  </WithPermission>
                </section>
              </React.Fragment>
            ),
          )}
        </AsideSection>
      </AsideBody>
    </AsideContainer>
  );
}

function DetailRow({
  icon: Icon,
  label,
  trailing,
  children,
}: {
  icon: LucideIcon;
  label: string;
  /** Ghost icon buttons, vertically centered at the row's right edge. */
  trailing?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-start gap-3">
      <span className="flex h-6 shrink-0 items-center">
        <Icon aria-hidden className="size-4 text-muted-foreground" />
      </span>
      <span className="sr-only">{label}: </span>
      <div className="min-w-0 flex-1">{children}</div>
      {trailing && (
        <div className="-mr-2 flex shrink-0 items-center self-center">
          {trailing}
        </div>
      )}
    </div>
  );
}

function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      className="text-muted-foreground"
      tooltip={copied ? "Copied" : label}
      startIcon={copied ? <Check /> : <Copy />}
      onClick={() => {
        void navigator.clipboard.writeText(value).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        });
      }}
    >
      {label}
    </Button>
  );
}

/** Routing options per maps app; each opens in a new tab. */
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

function DirectionsMenu({ address }: { address: string }) {
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <UIButton
          variant="ghost"
          size="icon-sm"
          className="text-muted-foreground"
          title="Directions"
          aria-label="Directions"
        >
          <Navigation />
        </UIButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-auto min-w-40">
        {mapApps(address).map(({ name, href }) => (
          <DropdownMenuItem
            key={name}
            render={<a href={href} target="_blank" rel="noreferrer" />}
          >
            {name}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const isWebUrl = (value: string) => /^https?:\/\//i.test(value);
/** Link text without the protocol or trailing slash. */
const displayUrl = (url: string) =>
  url.replace(/^https?:\/\//i, "").replace(/\/$/, "");
/** Host only, so the row stays short; the full link is on hover and in copy. */
const hostnameOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return displayUrl(url);
  }
};
/** Icon-led facts about the class itself; schedules and people follow below. */
function ClassDetails({
  location,
  locationType,
  lowerLevel,
  upperLevel,
}: {
  location?: string | null;
  locationType?: string | null;
  lowerLevel: number | null;
  upperLevel: number | null;
}) {
  // Only http(s) links are rendered as hrefs; anything else stays plain text.
  const isLink =
    locationType === "MeetingLink" && !!location && isWebUrl(location);

  return (
    <AsideSection className="gap-3">
      {lowerLevel && upperLevel ? (
        <DetailRow icon={BarChart3} label="Level">
          {lowerLevel === upperLevel
            ? `Level ${lowerLevel}`
            : `Levels ${lowerLevel}–${upperLevel}`}
        </DetailRow>
      ) : null}
      {!location ? (
        <DetailRow icon={MapPin} label="Location">
          <span className="text-muted-foreground">No location set</span>
        </DetailRow>
      ) : isLink ? (
        <DetailRow
          icon={Link2}
          label="Location"
          trailing={
            <>
              <Button
                asChild
                variant="ghost"
                size="icon-sm"
                className="text-muted-foreground"
                tooltip="Join online class"
                startIcon={<Video />}
              >
                <a
                  href={location}
                  target="_blank"
                  rel="noreferrer"
                  title={location}
                >
                  Join online class
                </a>
              </Button>
              <CopyButton value={location} label="Copy meeting link" />
            </>
          }
        >
          <span className="block leading-6">Online class</span>
          <span className="block truncate text-sm text-muted-foreground">
            {hostnameOf(location)}
          </span>
        </DetailRow>
      ) : (
        <DetailRow
          icon={MapPin}
          label="Location"
          trailing={
            <>
              {locationType !== "MeetingLink" && (
                <DirectionsMenu address={location} />
              )}
              <CopyButton value={location} label="Copy address" />
            </>
          }
        >
          <span className="line-clamp-2 break-words" title={location}>
            {location}
          </span>
        </DetailRow>
      )}
    </AsideSection>
  );
}

function SectionLabel({
  children,
  count,
}: {
  children: React.ReactNode;
  count?: number;
}) {
  return (
    <h3 className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
      {children}
      {!!count && (
        <span className="rounded-full bg-muted px-1.5 text-xs tabular-nums">
          {count}
        </span>
      )}
    </h3>
  );
}

/** Long descriptions collapse to a few lines with a toggle. */
function ClampedText({ text }: { text?: string | null }) {
  const [expanded, setExpanded] = useState(false);
  if (!text) return <p className="text-muted-foreground">No description</p>;
  const long = text.length > 220;
  return (
    <div className="space-y-1">
      <p className={cn(long && !expanded && "line-clamp-4")}>{text}</p>
      {long && (
        <button
          type="button"
          className="text-sm font-medium text-primary hover:underline"
          onClick={() => setExpanded((v) => !v)}
        >
          {expanded ? "Show less" : "Show more"}
        </button>
      )}
    </div>
  );
}
