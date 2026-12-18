"use client";

import { SimpleTooltip } from "@/components/ui/tooltip";
import { formatMonthYearRange, formatWeekday } from "@/lib/date-format";
import { isVerticalScroller, scrollToElement } from "@/lib/dom";
import { getEntityAccentColor } from "@/lib/entity-accent";
import { formatTimeRange } from "@/lib/schedule-fmt";
import { Temporal } from "@/lib/temporal";
import { cn } from "@/lib/utils";
import type {
  CalendarOptions,
  DayCellInfo,
  DayHeaderInfo,
  DayLaneInfo,
  EventClickInfo,
  EventDisplayInfo,
  NowIndicatorHeaderInfo,
  NowIndicatorLineInfo,
  PluginInput,
  SlotHeaderInfo,
  SlotLaneInfo,
  ViewDisplayInfo,
} from "@fullcalendar/react";
import FullCalendarComponent from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/react/daygrid";
import timeGridPlugin from "@fullcalendar/react/timegrid";
import "@fullcalendar/react/skeleton.css";
import { Clock } from "lucide-react";
import {
  createContext,
  type RefObject,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import useMeasure from "react-use-measure";
import {
  CalendarView,
  DAYVIEW_TRIGGER_WIDTH_PX,
  FIRST_DAY_OF_WEEK,
  isOddDay,
} from "./constants";
import { DayViewHeader } from "./day-view-header";
import { useFullCalendarContext } from "./fullcalendar-context";
import { FullCalendarNowButton } from "./fullcalendar-now-button";
import "./fullcalendar.css";
import { isTimeGridView, toPlainDate } from "./utils";

const DEFAULT_PLUGINS: PluginInput[] = [dayGridPlugin, timeGridPlugin];

// Context updates the event content without changing FullCalendar options,
// which would rebuild custom views and discard their scroll position.
const SelectedEventContext = createContext<string | null>(null);

type RevealRequest = { eventId: string; id: number };
const RevealEventContext = createContext<{
  request: RevealRequest | null;
  handledId: RefObject<number>;
} | null>(null);

// Literal class names so Tailwind generates them; consumed by fullcalendar.css.
const TODAY_COLUMN_CLASSES = [
  "[--calendar-today-column:0]",
  "[--calendar-today-column:1]",
  "[--calendar-today-column:2]",
  "[--calendar-today-column:3]",
  "[--calendar-today-column:4]",
  "[--calendar-today-column:5]",
  "[--calendar-today-column:6]",
];

const GRID_COLUMN_BORDER =
  "border-l border-(--calendar-grid-border) first:border-l-0";
const TIME_GRID_GUTTER_CLASS = "pl-7 pr-px";
const TABLE_BODY_BASE_CLASS =
  "relative before:pointer-events-none before:absolute before:inset-x-0 before:-top-2.5 before:z-10 before:h-2.5 before:opacity-0 before:shadow-bottom before:transition-opacity before:duration-150 before:content-[''] in-data-[calendar-scrolled=true]:before:opacity-100 [&_[role=rowheader]]:min-w-(--calendar-time-axis-width) [&_[role=rowheader]]:shrink-0";
const EVENT_SELECTED_RING_CLASS =
  "has-[>div>[data-event-selected=true]]:border-primary has-[>div>[data-event-selected=true]]:ring-1 has-[>div>[data-event-selected=true]]:ring-primary";

const DEFAULT_VIEWS: NonNullable<CalendarOptions["views"]> = {
  [CalendarView.Month]: {
    navLinks: true,
    dayHeaderRowClass: "",
    dayHeaderAlign: "center",
    dayHeaderFormat: { weekday: "short" },
    dayRowClass: "min-h-24 border-b border-(--calendar-grid-border)",
    dayCellInnerClass: "px-1",
    dayCellTopClass: "flex justify-end p-1",
    dayCellTopInnerClass: "block",
    dayMaxEvents: true,
    fixedWeekCount: false,
    rowEventClass: cn(
      "@container mx-0 my-0.5 rounded-md border border-transparent bg-(--fc-event-color) text-(--fc-event-contrast-color) hover:bg-accent",
      EVENT_SELECTED_RING_CLASS,
    ),
    rowEventInnerClass: "min-w-0",
    moreLinkClass:
      "mx-1 my-0.5 rounded px-1 py-0.5 text-xs text-muted-foreground hover:bg-accent hover:text-foreground",
    moreLinkInnerClass: "block",
  },
  [CalendarView.Week]: {
    className: TIME_GRID_GUTTER_CLASS,
    titleFormat: ({ start, end }) => {
      const asPlainDate = ({ year, month, day }: typeof start) =>
        // FullCalendar's formatter uses zero-based months.
        Temporal.PlainDate.from({ year, month: month + 1, day });
      return formatMonthYearRange(
        asPlainDate(start),
        asPlainDate(end ?? start),
      );
    },
  },
  [CalendarView.Day]: {
    nowIndicatorDotClass: "hidden!",
    fillerClass: ({ inTableHeader }) => (inTableHeader ? "hidden!" : ""),
    tableHeaderClass: "[&_[role=cell]]:hidden!",
    tableBodyClass: cn(TABLE_BODY_BASE_CLASS, TIME_GRID_GUTTER_CLASS),
  },
};

const toHour12 = (hour: number) => hour % 12 || 12;

function getEventTimeLabel({ start, end, allDay }: EventDisplayInfo["event"]) {
  return start && !allDay ? formatTimeRange(start, end ?? start) : "";
}

/** The time grid body is the widest vertical scroller in a view. */
function findViewScroller(viewEl: HTMLElement) {
  return Array.from(viewEl.querySelectorAll("div"))
    .filter(isVerticalScroller)
    .sort((a, b) => b.clientWidth - a.clientWidth)[0];
}

function getDayHeaderClass(info: DayHeaderInfo) {
  if (info.view.type === CalendarView.Day) {
    return "overflow-hidden [&>[aria-hidden=true]]:w-full";
  }
  if (info.view.type === CalendarView.Month) {
    return GRID_COLUMN_BORDER;
  }
  return cn(
    "overflow-hidden",
    GRID_COLUMN_BORDER,
    info.isToday &&
      "relative overflow-visible after:pointer-events-none after:absolute after:-right-px after:-bottom-px after:-left-px after:h-[2px] after:bg-primary after:content-['']",
    isOddDay(info.dow, FIRST_DAY_OF_WEEK) && "bg-muted",
  );
}

function renderDayHeaderContent(info: DayHeaderInfo) {
  if (info.view.type === CalendarView.Month) {
    return (
      <div className="py-2.5 text-center text-sm font-medium text-muted-foreground">
        {info.text}
      </div>
    );
  }
  if (info.view.type === CalendarView.Day) {
    return (
      <DayViewHeader currentDate={toPlainDate(info.view.calendar, info.date)} />
    );
  }
  return <WeekHeaderContent info={info} />;
}

function getDayLaneClass(info: DayLaneInfo) {
  return info.view.type === CalendarView.Day ? "" : GRID_COLUMN_BORDER;
}

function getDayCellClass(info: DayCellInfo) {
  return cn(
    "border border-(--calendar-grid-border)",
    info.isToday && "bg-primary/10",
    info.isOther && "bg-muted/25",
  );
}

function renderDayCellTopContent(info: DayCellInfo) {
  return (
    <span
      className={cn(
        "flex size-7 items-center justify-center rounded-full text-sm",
        info.isOther && "text-muted-foreground",
        info.isToday && "bg-primary font-medium text-primary-foreground",
      )}
    >
      {info.dayNumberText}
    </span>
  );
}

function getSlotLaneClass(info: SlotLaneInfo) {
  const todayIndex = toPlainDate(
    info.view.calendar,
    info.view.currentStart,
  ).until(Temporal.Now.plainDateISO()).days;

  return cn(
    "min-h-(--calendar-slot-min-height)! border-t border-(--calendar-grid-border)",
    info.isMinor && "border-dotted",
    info.view.type === CalendarView.Week && TODAY_COLUMN_CLASSES[todayIndex],
    info.view.type === CalendarView.Day &&
      todayIndex === 0 &&
      "in-data-[calendar-week-as-day=true]:bg-(--calendar-today-background)",
  );
}

function renderSlotHeaderContent(info: SlotHeaderInfo) {
  const hour = Math.floor((info.time?.milliseconds ?? 0) / 3_600_000) % 24;

  return (
    <div className="w-(--calendar-time-axis-width) pr-2 pl-2">
      <span className="font-medium">{toHour12(hour)}</span>
      <span className="pl-0.5 align-[0.5px] text-xs text-muted-foreground">
        {hour >= 12 ? "PM" : "AM"}
      </span>
    </div>
  );
}

const noop = () => undefined;
const subscribeNever = () => noop;

// The server's clock and timezone differ from the browser's, so the time
// is rendered only after hydration.
function NowIndicatorLabel({ date }: { date: Date }) {
  const isClient = useSyncExternalStore(
    subscribeNever,
    () => true,
    () => false,
  );
  if (!isClient) return null;
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${toHour12(date.getHours())}:${minutes}`;
}

function renderNowIndicatorHeaderContent(info: NowIndicatorHeaderInfo) {
  return <NowIndicatorLabel date={info.date} />;
}

function renderNowIndicatorLineContent(info: NowIndicatorLineInfo) {
  if (info.view.type !== CalendarView.Week) return null;

  const dayIndex =
    (info.date.getDay() - info.view.currentStart.getDay() + 7) % 7;

  return (
    <div
      aria-hidden
      className="pointer-events-none absolute -top-0.5 border-t-2 border-(--fc-now-indicator-color)/25"
      style={{
        left: `calc(${-dayIndex * 100}% - ${dayIndex}px)`,
        width: "calc(700% + 6px)",
      }}
    />
  );
}

function renderEventContent(info: EventDisplayInfo) {
  if (info.view.type === CalendarView.Month) {
    return <MonthEventContent info={info} />;
  }
  return <CalendarEventContent info={info} />;
}

type FullCalendarProps = Omit<CalendarOptions, "class" | "className"> & {
  className?: string;
  weekAsDay?: boolean;
  selectedEventId?: string | null;
  /** null waits for a selected event's time; undefined keeps the 8 AM default. */
  initialScrollTime?: string | null;
};

export function FullCalendar({
  selectedEventId = null,
  eventClick,
  ...props
}: FullCalendarProps) {
  const [revealRequest, setRevealRequest] = useState<RevealRequest | null>(
    null,
  );
  const handledRevealId = useRef(0);
  const reveal = useMemo(
    () => ({ request: revealRequest, handledId: handledRevealId }),
    [revealRequest],
  );
  const handleEventClick = useCallback(
    (info: EventClickInfo) => {
      setRevealRequest((prev) => ({
        eventId: info.event.id,
        id: (prev?.id ?? 0) + 1,
      }));
      eventClick?.(info);
    },
    [eventClick],
  );

  return (
    <SelectedEventContext value={selectedEventId}>
      <RevealEventContext value={reveal}>
        <FullCalendarBody {...props} eventClick={handleEventClick} />
      </RevealEventContext>
    </SelectedEventContext>
  );
}

/**
 * Scrolls a clicked event fully into view once the layout settles. Opening
 * the side panel can switch views, so a remounted event can still claim it.
 */
function useRevealOnClick(eventId: string) {
  const reveal = useContext(RevealEventContext);
  const ref = useRef<HTMLDivElement>(null);
  const request = reveal?.request;
  const handledId = reveal?.handledId;

  useEffect(() => {
    if (!request || !handledId || request.eventId !== eventId) return;
    if (handledId.current === request.id) return;
    // Wait out the side panel's 200ms open transition, which can switch views.
    const timeout = window.setTimeout(() => {
      const card =
        ref.current?.closest<HTMLElement>("[role='listitem']") ??
        ref.current?.parentElement?.parentElement ??
        ref.current;
      if (!card?.isConnected) return;
      handledId.current = request.id;
      scrollToElement(card, { block: "nearest" });
    }, 200);
    return () => window.clearTimeout(timeout);
  }, [request, handledId, eventId]);

  return ref;
}

function FullCalendarBody({
  className,
  weekAsDay,
  plugins,
  views,
  initialView,
  initialScrollTime,
  slotMinHeight = 40,
  viewDidMount: onViewDidMount,
  viewWillUnmount: onViewWillUnmount,
  slotLaneDidMount: onSlotLaneDidMount,
  nowIndicatorLineDidMount: onNowIndicatorLineDidMount,
  nowIndicatorLineWillUnmount: onNowIndicatorLineWillUnmount,
  ...opts
}: Omit<FullCalendarProps, "selectedEventId">) {
  const { controller, setIsNarrow, viewType } = useFullCalendarContext();
  const calendarContainerRef = useRef<HTMLDivElement>(null);
  const [isScrolled, setIsScrolled] = useState(false);
  const [nowMarker, setNowMarker] = useState<HTMLElement | null>(null);
  const [mountedView, setMountedView] = useState<
    (ViewDisplayInfo & { el: HTMLElement }) | null
  >(null);
  const initializedViews = useRef(new WeakSet<HTMLElement>());

  const handleViewDidMount = useCallback(
    (info: ViewDisplayInfo & { el: HTMLElement }) => {
      const scroller = findViewScroller(info.el);
      setIsScrolled((scroller?.scrollTop ?? 0) > 0);
      setMountedView(info);
      onViewDidMount?.(info);
    },
    [onViewDidMount],
  );

  const handleViewWillUnmount = useCallback(
    (info: ViewDisplayInfo & { el: HTMLElement }) => {
      setMountedView((current) => (current?.el === info.el ? null : current));
      onViewWillUnmount?.(info);
    },
    [onViewWillUnmount],
  );

  const handleScroll = useCallback((event: React.UIEvent<HTMLDivElement>) => {
    const target = event.target;
    if (
      target instanceof HTMLElement &&
      target.closest("[data-calendar-scrolled]") &&
      !target.closest("[role='columnheader']") &&
      target.scrollHeight > target.clientHeight
    ) {
      setIsScrolled(target.scrollTop > 0);
    }
  }, []);

  const handleNowIndicatorLineDidMount = useCallback(
    (info: NowIndicatorLineInfo & { el: HTMLElement }) => {
      setNowMarker(info.el);
      onNowIndicatorLineDidMount?.(info);
    },
    [onNowIndicatorLineDidMount],
  );

  const handleNowIndicatorLineWillUnmount = useCallback(
    (info: NowIndicatorLineInfo & { el: HTMLElement }) => {
      setNowMarker((marker) => (marker === info.el ? null : marker));
      onNowIndicatorLineWillUnmount?.(info);
    },
    [onNowIndicatorLineWillUnmount],
  );

  const handleSlotLaneDidMount = useCallback(
    (info: SlotLaneInfo & { el: HTMLElement }) => {
      info.el.dataset.calendarSlotLane = "";
      onSlotLaneDidMount?.(info);
    },
    [onSlotLaneDidMount],
  );

  const mergedPlugins = useMemo(
    () =>
      plugins?.length ? [...DEFAULT_PLUGINS, ...plugins] : DEFAULT_PLUGINS,
    [plugins],
  );

  const mergedViews = useMemo(() => {
    if (!views) return DEFAULT_VIEWS;
    const merged = { ...DEFAULT_VIEWS, ...views };
    for (const [name, defaults] of Object.entries(DEFAULT_VIEWS)) {
      merged[name] = { ...defaults, ...views[name] };
    }
    return merged;
  }, [views]);

  useLayoutEffect(() => {
    if (
      !mountedView ||
      initializedViews.current.has(mountedView.el) ||
      !isTimeGridView(mountedView.view.type) ||
      initialScrollTime === null
    )
      return;
    // Native scrollToTime keeps its target through FullCalendar's measurements.
    // A waiting selection leaves the actual grid visible at the 8 AM default.
    if (initialScrollTime !== undefined) {
      mountedView.view.calendar.scrollToTime(initialScrollTime);
    }
    initializedViews.current.add(mountedView.el);
  }, [mountedView, initialScrollTime]);

  // Let the selected view respond to the available calendar width.
  useEffect(() => {
    const container = calendarContainerRef.current;
    if (!container) return;

    const observer = new ResizeObserver(([entry]) => {
      const width =
        entry?.borderBoxSize[0]?.inlineSize ?? entry?.contentRect.width;
      if (width) setIsNarrow(width < DAYVIEW_TRIGGER_WIDTH_PX);
    });

    observer.observe(container);
    return () => observer.disconnect();
  }, [setIsNarrow]);

  return (
    <div
      style={
        {
          "--fc-now-indicator-color": "#FF4146",
          "--calendar-grid-border": "#ddd",
          "--calendar-time-axis-width": "54px",
          "--calendar-today-background":
            "color-mix(in srgb, var(--primary) 10%, var(--background))",
          // v7's numeric slotMinHeight is applied only after layout measurement.
          "--calendar-slot-min-height": `${slotMinHeight}px`,
        } as React.CSSProperties
      }
      className={cn("@container/calendar relative h-full", className)}
      ref={calendarContainerRef}
      data-calendar-scrolled={isScrolled}
      data-calendar-view={viewType}
      data-calendar-week-as-day={weekAsDay ? "true" : undefined}
      onScrollCapture={handleScroll}
    >
      <FullCalendarComponent
        controller={controller}
        plugins={mergedPlugins}
        views={mergedViews}
        initialView={initialView ?? CalendarView.Week}
        scrollTimeReset={false}
        scrollTime="08:00:00"
        height="100%"
        headerToolbar={false}
        borderless
        allDaySlot={false}
        firstDay={FIRST_DAY_OF_WEEK}
        slotMinHeight={slotMinHeight}
        tableHeaderClass="bg-background"
        tableBodyClass={TABLE_BODY_BASE_CLASS}
        dayHeaderDividerClass="border-b border-(--calendar-grid-border)"
        dayHeaderAlign="start"
        dayHeaderRowClass="[&>[role=cell]]:min-w-(--calendar-time-axis-width) [&>[role=cell]]:shrink-0"
        dayHeaderInnerClass="block w-full max-w-full p-0"
        dayHeaderClass={getDayHeaderClass}
        dayHeaderContent={renderDayHeaderContent}
        dayLaneClass={getDayLaneClass}
        dayLaneInnerClass="m-0"
        dayCellClass={getDayCellClass}
        dayCellTopContent={renderDayCellTopContent}
        slotHeaderClass="min-w-(--calendar-time-axis-width) shrink-0 min-h-(--calendar-slot-min-height)! justify-start items-start border-none"
        slotHeaderInnerClass="p-0"
        slotHeaderDividerClass="border-none"
        slotLaneClass={getSlotLaneClass}
        slotLaneDidMount={handleSlotLaneDidMount}
        slotHeaderContent={renderSlotHeaderContent}
        nowIndicator
        nowIndicatorHeaderClass="[&:not([style])]:invisible left-2 right-auto -translate-y-[calc(50%-1px)] whitespace-nowrap rounded-full bg-(--fc-now-indicator-color) px-1.5 text-sm text-primary-foreground"
        nowIndicatorHeaderContent={renderNowIndicatorHeaderContent}
        nowIndicatorLineClass="[&:not([style])]:invisible -mt-px border-t-2 border-(--fc-now-indicator-color)"
        nowIndicatorLineContent={renderNowIndicatorLineContent}
        nowIndicatorLineDidMount={handleNowIndicatorLineDidMount}
        nowIndicatorLineWillUnmount={handleNowIndicatorLineWillUnmount}
        nowIndicatorDotClass="[&:not([style])]:invisible -ms-1 -mt-1 size-2 rounded-full bg-(--fc-now-indicator-color)"
        eventColor="var(--card)"
        eventDisplay="block"
        eventContrastColor="var(--card-foreground)"
        eventClass="cursor-pointer select-none focus-visible:outline-2 outline-ring/50"
        columnEventClass={cn(
          "my-[1px] mr-[2px] rounded-sm border border-border bg-(--fc-event-color) text-(--fc-event-contrast-color) shadow hover:bg-accent",
          EVENT_SELECTED_RING_CLASS,
        )}
        columnEventInnerClass="h-full p-0"
        eventContent={renderEventContent}
        viewDidMount={handleViewDidMount}
        viewWillUnmount={handleViewWillUnmount}
        {...opts}
      />
      {nowMarker && isTimeGridView(viewType) && (
        <FullCalendarNowButton marker={nowMarker} />
      )}
    </div>
  );
}

function WeekHeaderContent({ info }: { info: DayHeaderInfo }) {
  const dayName = formatWeekday(info.date, "long");
  const dayNameShort = formatWeekday(info.date, "short");

  return (
    <div className="w-full p-2 pt-3 text-left">
      <div
        className={cn(
          "font-display text-lg leading-tight font-medium text-foreground",
          info.isToday && "font-semibold text-primary",
        )}
      >
        {info.dayNumberText || info.date.getDate()}
      </div>
      <div
        className={cn(
          "truncate text-sm font-medium text-muted-foreground",
          info.isToday && "text-primary",
        )}
      >
        <span className="hidden @4xl/calendar:inline">{dayName}</span>
        <span className="@4xl/calendar:hidden">{dayNameShort}</span>
      </div>
    </div>
  );
}

function MonthEventContent({ info: { event } }: { info: EventDisplayInfo }) {
  const revealRef = useRevealOnClick(event.id);
  const selectedEventId = useContext(SelectedEventContext);
  const isSelected = selectedEventId === event.id;
  const color = getEntityAccentColor(event.title);
  const timeRangeLabel = getEventTimeLabel(event);
  const [hoverOpen, setHoverOpen] = useState(false);
  const [focusOpen, setFocusOpen] = useState(false);

  // FullCalendar puts keyboard focus on the outer event element; mirror :focus-visible
  // so keyboard users can open the tooltip without a second tab stop, while clicks
  // and Escape still dismiss it cleanly.
  useEffect(() => {
    const eventEl = revealRef.current?.closest<HTMLElement>("[tabindex], a");
    if (!eventEl) return;
    const onFocus = () => setFocusOpen(eventEl.matches(":focus-visible"));
    const onBlur = () => setFocusOpen(false);
    eventEl.addEventListener("focus", onFocus);
    eventEl.addEventListener("blur", onBlur);
    return () => {
      eventEl.removeEventListener("focus", onFocus);
      eventEl.removeEventListener("blur", onBlur);
    };
  }, [revealRef]);

  return (
    <SimpleTooltip
      open={hoverOpen || focusOpen}
      onOpenChange={(nextOpen) => {
        setHoverOpen(nextOpen);
        if (!nextOpen) setFocusOpen(false);
      }}
      content={`${event.title}${timeRangeLabel ? ` · ${timeRangeLabel}` : ""}`}
    >
      <div
        ref={revealRef}
        data-event-selected={isSelected}
        className="flex min-w-0 items-center gap-1.5 px-1.5 py-1 text-xs"
      >
        <span
          aria-hidden
          className="h-3 w-1 shrink-0 rounded-full"
          style={{ backgroundColor: color }}
        />
        <span className="min-w-0 truncate font-medium">{event.title}</span>
        {isSelected && <span className="sr-only">Selected</span>}
        {timeRangeLabel && (
          <>
            <span className="sr-only">{timeRangeLabel}</span>
            <span
              aria-hidden
              className="ml-auto hidden shrink-0 text-muted-foreground @min-[220px]:inline"
            >
              {timeRangeLabel}
            </span>
          </>
        )}
      </div>
    </SimpleTooltip>
  );
}

function CalendarEventContent({ info: { event } }: { info: EventDisplayInfo }) {
  const revealRef = useRevealOnClick(event.id);
  const selectedEventId = useContext(SelectedEventContext);
  const isSelected = selectedEventId === event.id;
  const color = getEntityAccentColor(event.title);
  const timeRangeLabel = getEventTimeLabel(event);

  const [innerEventRef, innerEventBounds] = useMeasure();
  const [titleRef, titleBounds] = useMeasure();
  const [innerEventHeight, setInnerEventHeight] = useState(0);
  const [titleHeight, setTitleHeight] = useState(0);

  if (innerEventBounds.height && innerEventBounds.height !== innerEventHeight) {
    setInnerEventHeight(innerEventBounds.height);
  }
  if (titleBounds.height && titleBounds.height !== titleHeight) {
    setTitleHeight(titleBounds.height);
  }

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
      ref={revealRef}
      data-event-selected={isSelected}
      className={cn(
        "flex h-full max-w-full flex-row gap-1 overflow-hidden px-1",
        mostTitleLines === 1 ? "py-0.5" : "pt-1 pb-3",
      )}
    >
      {isSelected && <span className="sr-only">Selected</span>}
      <div
        style={{ "--avatar-bg": color } as React.CSSProperties}
        className={cn(
          "box-border w-1.5 shrink-0 translate-0 rounded bg-(--avatar-bg)",
          mostTitleLines === 1 ? "h-full" : "h-[min(70%,4rem)]",
        )}
      />
      <div
        ref={innerEventRef}
        className="@container-[size] flex w-full min-w-0 flex-col text-(--fc-event-contrast-color)"
      >
        <span
          ref={titleRef}
          style={{ "--line-clamp": mostTitleLines } as React.CSSProperties}
          lang="en"
          className={cn(
            "shrink-0 text-sm wrap-break-word hyphens-auto",
            mostTitleLines === 1 && "leading-none",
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
