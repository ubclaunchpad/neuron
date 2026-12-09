"use client";

import { backgroundColors } from "@/components/ui/avatar";
import { useBreakpoint } from "@/hooks/use-breakpoint";
import { formatWeekday } from "@/lib/date-format";
import { Temporal } from "@/lib/temporal";
import { cn } from "@/lib/utils";
import { createPrng } from "@/utils/prngUtils";
import FullCalendarComponent, {
  type CalendarOptions,
  type DatesSetInfo,
  type DayCellInfo,
  type DayHeaderInfo,
  type DayLaneInfo,
  type EventDisplayInfo,
  type NowIndicatorHeaderInfo,
  type PluginInput,
  type SlotHeaderInfo,
  type SlotLaneInfo,
} from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/react/daygrid";
import timeGridPlugin from "@fullcalendar/react/timegrid";
import "@fullcalendar/react/skeleton.css";
import { Clock } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import useMeasure from "react-use-measure";
import {
  CalendarView,
  DAYVIEW_TRIGGER_WIDTH_PX,
  FIRST_DAY_OF_WEEK,
  isOddDay,
} from "./constants";
import { DayViewHeader } from "./day-view-header";
import { useFullCalendarContext } from "./fullcalendar-context";

const DEFAULT_PLUGINS: PluginInput[] = [dayGridPlugin, timeGridPlugin];

const DEFAULT_VIEWS: NonNullable<CalendarOptions["views"]> = {
  [CalendarView.Week]: {
    className: "pl-7",
  },
  [CalendarView.Day]: {
    tableHeaderClass: "[&>div>div:first-child]:hidden",
    tableBodyClass: "pl-4",
  },
};

function parseZonedDateTime(iso: string): Temporal.ZonedDateTime {
  const tz = Temporal.Now.timeZoneId();
  return /(?:Z|[+-]\d{2}:\d{2})$/.test(iso)
    ? Temporal.Instant.from(iso).toZonedDateTimeISO(tz)
    : Temporal.PlainDateTime.from(iso).toZonedDateTime(tz);
}

function formatCompactTimeRange(startStr: string, endStr: string): string {
  if (!startStr.includes("T")) return "";

  const start = parseZonedDateTime(startStr);
  const end = endStr.includes("T") ? parseZonedDateTime(endStr) : start;

  if (start.epochMilliseconds === end.epochMilliseconds) {
    const hour12 = start.hour % 12 || 12;
    const min = String(start.minute).padStart(2, "0");
    const period = start.hour >= 12 ? "PM" : "AM";
    return `${hour12}:${min} ${period}`;
  }

  const formatPart = (zdt: Temporal.ZonedDateTime, includePeriod: boolean) => {
    const hour12 = zdt.hour % 12 || 12;
    const min =
      zdt.minute === 0 ? "" : `:${String(zdt.minute).padStart(2, "0")}`;
    const period = includePeriod ? (zdt.hour >= 12 ? "PM" : "AM") : "";
    return `${hour12}${min}${period}`;
  };

  const startIsPm = start.hour >= 12;
  const endIsPm = end.hour >= 12;
  const samePeriod = startIsPm === endIsPm;
  return `${formatPart(start, !samePeriod)}–${formatPart(end, true)}`;
}

function getDayHeaderClass(info: DayHeaderInfo) {
  return cn(
    "overflow-hidden",
    info.view.type !== CalendarView.Day &&
      cn(
        "border-l border-border first:border-l-0",
        info.isToday &&
          "relative overflow-visible after:pointer-events-none after:absolute after:-right-px after:-bottom-px after:-left-px after:h-[2px] after:bg-primary after:content-['']",
        isOddDay(info.dow, FIRST_DAY_OF_WEEK) && "bg-muted",
      ),
  );
}

function renderDayHeaderContent(info: DayHeaderInfo) {
  if (info.view.type === CalendarView.Month) {
    return <div>{info.text}</div>;
  }
  if (info.view.type === CalendarView.Day) {
    return <DayViewHeader />;
  }
  return <WeekHeaderContent info={info} />;
}

function getDayLaneClass(info: DayLaneInfo) {
  return cn(
    info.view.type !== CalendarView.Day &&
      "border-l border-border first:border-l-0",
    info.isToday
      ? "bg-primary/10"
      : info.view.type !== CalendarView.Day &&
          isOddDay(info.dow, FIRST_DAY_OF_WEEK) &&
          "bg-muted",
  );
}

function getDayCellClass(info: DayCellInfo) {
  return cn("border border-border", info.isToday && "bg-primary/10");
}

function getSlotLaneClass(info: SlotLaneInfo) {
  return cn("border-t border-border", info.isMinor && "border-dotted");
}

function renderSlotHeaderContent(info: SlotHeaderInfo) {
  const totalMinutes = Math.floor((info.time?.milliseconds ?? 0) / 60_000);
  const hour24 = Math.floor(totalMinutes / 60) % 24;
  const hour12 = hour24 % 12 || 12;
  const period = hour24 >= 12 ? "PM" : "AM";

  return (
    <div className="pr-2 pl-2">
      <span className="font-medium">{hour12}</span>
      <span className="pl-0.5 align-[0.5px] text-xs text-muted-foreground">
        {period}
      </span>
    </div>
  );
}

function renderNowIndicatorHeaderContent(info: NowIndicatorHeaderInfo) {
  const h = info.date.getHours() % 12 || 12;
  const m = String(info.date.getMinutes()).padStart(2, "0");
  return `${h}:${m}`;
}

function renderEventContent(info: EventDisplayInfo) {
  return <CalendarEventContent info={info} />;
}

export function FullCalendar({
  className,
  plugins,
  views,
  initialView,
  datesSet: onDatesSet,
  ...opts
}: Omit<CalendarOptions, "class" | "className"> & {
  className?: string;
}) {
  const { controller, setCurrentDate, setIsNarrow } = useFullCalendarContext();
  const calendarContainerRef = useRef<HTMLDivElement>(null);

  const mergedPlugins = useMemo(
    () =>
      plugins?.length ? [...DEFAULT_PLUGINS, ...plugins] : DEFAULT_PLUGINS,
    [plugins],
  );

  const mergedViews = useMemo(() => {
    if (!views) return DEFAULT_VIEWS;
    return {
      ...DEFAULT_VIEWS,
      ...views,
      [CalendarView.Week]: {
        ...DEFAULT_VIEWS[CalendarView.Week],
        ...views[CalendarView.Week],
      },
      [CalendarView.Day]: {
        ...DEFAULT_VIEWS[CalendarView.Day],
        ...views[CalendarView.Day],
      },
    };
  }, [views]);

  // Initialize the scroll position to 2 hours before the now indicator, clamped to 00:00:00.
  const defaultScrollTime = useMemo(() => {
    const now = Temporal.Now.zonedDateTimeISO();
    const twoHoursAgo = now.subtract({ hours: 2 });
    const clampedTime =
      Temporal.PlainDate.compare(twoHoursAgo.toPlainDate(), now.toPlainDate()) <
      0
        ? new Temporal.PlainTime(0, 0, 0)
        : twoHoursAgo.toPlainTime();
    return clampedTime.toString({ smallestUnit: "second" });
  }, []);

  // Switch between week and day view automatically at narrow container widths.
  useEffect(() => {
    const container = calendarContainerRef.current;
    if (!container) return;

    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const width =
        entry.borderBoxSize[0]?.inlineSize ?? entry.contentRect.width;
      if (!width) return;

      const narrow = width < DAYVIEW_TRIGGER_WIDTH_PX;
      setIsNarrow(narrow);

      const viewType = controller.view?.type;
      if (narrow && viewType === CalendarView.Week) {
        controller.changeView(CalendarView.Day);
      } else if (!narrow && viewType === CalendarView.Day) {
        controller.changeView(CalendarView.Week);
      }
    });

    observer.observe(container);
    return () => observer.disconnect();
  }, [controller, setIsNarrow]);

  const handleDatesSet = useCallback(
    (info: DatesSetInfo) => {
      const isoDate = info.view.calendar.formatIso(
        info.view.calendar.getDate(),
        true,
      );
      const nextDate = Temporal.PlainDate.from(isoDate.slice(0, 10));
      setCurrentDate((prev) => (prev.equals(nextDate) ? prev : nextDate));
      onDatesSet?.(info);
    },
    [setCurrentDate, onDatesSet],
  );

  return (
    <div
      style={
        {
          "--fc-now-indicator-color": "#FF4146",
        } as React.CSSProperties
      }
      className={cn("h-full", className)}
      ref={calendarContainerRef}
    >
      <FullCalendarComponent
        controller={controller}
        plugins={mergedPlugins}
        views={mergedViews}
        initialView={initialView ?? CalendarView.Week}
        scrollTimeReset={false}
        scrollTime={defaultScrollTime}
        height="100%"
        headerToolbar={false}
        borderless
        allDaySlot={false}
        firstDay={FIRST_DAY_OF_WEEK}
        slotMinHeight={40}
        tableHeaderClass="bg-background"
        dayHeaderDividerClass="border-b border-border"
        dayHeaderAlign="start"
        dayHeaderInnerClass="block w-full max-w-full p-0"
        dayHeaderClass={getDayHeaderClass}
        dayHeaderContent={renderDayHeaderContent}
        dayLaneClass={getDayLaneClass}
        dayLaneInnerClass="m-0"
        dayCellClass={getDayCellClass}
        slotHeaderClass="justify-start items-start border-none"
        slotHeaderInnerClass="p-0"
        slotHeaderDividerClass="border-none"
        slotLaneClass={getSlotLaneClass}
        slotHeaderContent={renderSlotHeaderContent}
        nowIndicator
        nowIndicatorHeaderClass="right-1 -translate-y-1/2 whitespace-nowrap rounded-full bg-(--fc-now-indicator-color) px-1.5 text-xs leading-5 font-medium text-white"
        nowIndicatorHeaderContent={renderNowIndicatorHeaderContent}
        nowIndicatorLineClass="-mt-px border-t-2 border-(--fc-now-indicator-color)"
        nowIndicatorDotClass="-ms-1 -mt-1 size-2 rounded-full bg-(--fc-now-indicator-color)"
        eventColor="var(--card)"
        eventContrastColor="var(--card-foreground)"
        eventClass="cursor-pointer select-none focus-visible:outline-2 outline-ring/50"
        columnEventClass="my-[1px] mr-[2px] rounded-sm border border-border bg-card text-card-foreground shadow-sm transition-colors hover:bg-accent/50"
        columnEventInnerClass="h-full p-0"
        eventContent={renderEventContent}
        datesSet={handleDatesSet}
        {...opts}
      />
    </div>
  );
}

function WeekHeaderContent({ info }: { info: DayHeaderInfo }) {
  const isMdUp = useBreakpoint("md");

  const dayName = formatWeekday(info.date, "long");
  const dayNameShort = formatWeekday(info.date, "short");

  return (
    <div className="w-full p-2 pt-3 text-left font-normal">
      <div
        className={cn(
          "font-display text-lg",
          info.isToday && "font-bold text-primary",
        )}
      >
        {info.dayNumberText || info.date.getDate()}
      </div>
      <div className={cn("truncate", info.isToday && "font-bold text-primary")}>
        {isMdUp ? dayName : dayNameShort}
      </div>
    </div>
  );
}

function CalendarEventContent({ info: { event } }: { info: EventDisplayInfo }) {
  const color = useMemo(() => {
    const prng = createPrng(event.title);
    return prng.shuffle(backgroundColors)[0]!;
  }, [event.title]);

  const timeRangeLabel = useMemo(
    () => formatCompactTimeRange(event.startStr, event.endStr),
    [event.startStr, event.endStr],
  );

  const [innerEventRef, innerEventBounds] = useMeasure();
  const [titleRef, titleBounds] = useMeasure();
  const [innerEventHeight, setInnerEventHeight] = useState(0);
  const [titleHeight, setTitleHeight] = useState(0);

  useEffect(() => {
    if (innerEventBounds.height) setInnerEventHeight(innerEventBounds.height);
  }, [innerEventBounds.height]);
  useEffect(() => {
    if (titleBounds.height) setTitleHeight(titleBounds.height);
  }, [titleBounds.height]);

  const titleLineHeight =
    16 /* 1rem */ * 0.875 /* font-size */ * 1.35; /* line-height */
  const mostTitleLines = Math.max(
    1,
    Math.floor(innerEventHeight / titleLineHeight),
  );

  const timeLineHeight = 3 /* size-3 */ * 4; /* 0.25rem */
  const hideTime =
    !timeRangeLabel || innerEventHeight < titleHeight + timeLineHeight;

  return (
    <div
      className={cn(
        "flex h-full max-w-full flex-row gap-1 overflow-hidden px-1",
        innerEventHeight === 0 && "opacity-0",
        mostTitleLines === 1 ? "py-0.5" : "pt-1 pb-3",
      )}
    >
      <div
        style={{ "--avatar-bg": color } as React.CSSProperties}
        className={cn(
          "border-box w-1.5 shrink-0 translate-0 rounded bg-primary",
          mostTitleLines === 1 ? "h-full" : "h-[min(70%,4rem)]",
          "bg-(--avatar-bg)",
        )}
      />
      <div
        ref={innerEventRef}
        className="@container-[size] flex w-full min-w-0 flex-col text-foreground"
      >
        <span
          ref={titleRef}
          style={{ "--line-clamp": mostTitleLines } as React.CSSProperties}
          lang="en"
          className={cn(
            "shrink-0 text-sm wrap-break-word hyphens-auto",
            mostTitleLines === 1 && "leading-[0.85]",
            // This is the equivalent of line-clamp-[--line-clamp]
            // however, this is not legal in tailwind so we have to do this workaround
            "overflow-hidden [display:-webkit-box] [-webkit-box-orient:vertical] [-webkit-line-clamp:var(--line-clamp)]",
          )}
        >
          {event.title}
        </span>
        <div
          className={cn(
            "flex gap-1 text-muted-foreground",
            hideTime && "hidden",
          )}
        >
          <Clock className="inline size-3" />
          <span className="truncate text-xs leading-3">{timeRangeLabel}</span>
        </div>
      </div>
    </div>
  );
}
