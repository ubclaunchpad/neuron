"use client";

import { backgroundColors } from "@/components/ui/avatar";
import { formatWeekday } from "@/lib/date-format";
import { getOffsetWithin, isVerticalScroller } from "@/lib/dom";
import { formatTimeRange } from "@/lib/schedule-fmt";
import { Temporal } from "@/lib/temporal";
import { cn } from "@/lib/utils";
import { createPrng } from "@/utils/prngUtils";
import type {
  CalendarOptions,
  DatesSetInfo,
  DayCellInfo,
  DayHeaderInfo,
  DayLaneInfo,
  EventDisplayInfo,
  NowIndicatorHeaderInfo,
  NowIndicatorLineInfo,
  PluginInput,
  SlotHeaderInfo,
  SlotLaneInfo,
  ViewApi,
  ViewDisplayInfo,
} from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/react/daygrid";
import timeGridPlugin from "@fullcalendar/react/timegrid";
import "@fullcalendar/react/skeleton.css";
import { Clock } from "lucide-react";
import dynamic from "next/dynamic";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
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

// The calendar's axes and scroll position require browser measurements.
const FullCalendarComponent = dynamic(() => import("@fullcalendar/react"), {
  ssr: false,
});

const DEFAULT_PLUGINS: PluginInput[] = [dayGridPlugin, timeGridPlugin];

// Context updates the event content without changing FullCalendar options,
// which would rebuild custom views and discard their scroll position.
const SelectedEventContext = createContext<string | null>(null);

// Literal class names so Tailwind generates them; consumed by .calendar-week-slot-lane.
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
    rowEventClass:
      "calendar-event-card @container mx-0 my-0.5 rounded-md border border-transparent bg-(--fc-event-color) text-(--fc-event-contrast-color) hover:bg-accent",
    rowEventInnerClass: "min-w-0",
    moreLinkClass:
      "mx-1 my-0.5 rounded px-1 py-0.5 text-xs text-muted-foreground hover:bg-accent hover:text-foreground",
    moreLinkInnerClass: "block",
  },
  [CalendarView.Week]: {
    className: "pl-7 pr-px",
  },
  [CalendarView.Day]: {
    nowIndicatorDotClass: "hidden!",
    tableHeaderClass: "[&_[role=cell]]:hidden!",
    tableBodyClass: "calendar-body pl-4",
  },
};

const toHour12 = (hour: number) => hour % 12 || 12;

const getEventColor = (title: string) =>
  createPrng(title).shuffle(backgroundColors)[0]!;

function getEventTimeLabel({ start, end, allDay }: EventDisplayInfo["event"]) {
  return start && !allDay ? formatTimeRange(start, end ?? start) : "";
}

function getDurationOption(view: ViewApi, name: string): number {
  return (view.getOption(name) as { milliseconds: number }).milliseconds;
}

/** The time grid body is the widest vertical scroller in a view. */
function findViewScroller(viewEl: HTMLElement) {
  return Array.from(viewEl.querySelectorAll("div"))
    .filter(isVerticalScroller)
    .sort((a, b) => b.clientWidth - a.clientWidth)[0];
}

/**
 * Calls `onReady` once a newly mounted time grid has laid out and applied its
 * initial `scrollTime`. Returns the observer still waiting on layout, if any.
 */
function watchTimeGridReady(
  viewEl: HTMLElement,
  view: ViewApi,
  scroller: HTMLElement | undefined,
  scrollBeforePaint: boolean,
  onReady: () => void,
) {
  const scrollTime = getDurationOption(view, "scrollTime");
  const slotMinTime = getDurationOption(view, "slotMinTime");
  const needsScroll = scrollTime > slotMinTime;
  let isReady = false;

  const check = () => {
    // New time grids already have CSS-sized slots. Position them before
    // paint without blanking a calendar that has finished its first load.
    if (scroller && scrollBeforePaint && needsScroll && !scroller.scrollTop) {
      const slotDuration = getDurationOption(view, "slotDuration");
      const slot = viewEl.querySelector(".calendar-slot-header");
      const slotHeight = slot?.getBoundingClientRect().height ?? 0;
      if (slot && slotHeight > 0 && slotDuration > 0) {
        scroller.scrollTop =
          getOffsetWithin(slot, scroller) +
          ((scrollTime - slotMinTime) / slotDuration) * slotHeight;
      }
    }
    if (
      !isReady &&
      (!scroller ||
        (scroller.clientHeight > 0 &&
          (!needsScroll ||
            scroller.scrollTop > 0 ||
            scroller.scrollHeight <= scroller.clientHeight)))
    ) {
      isReady = true;
      onReady();
    }
  };

  check();
  if (isReady || !scroller) return null;
  const observer = new ResizeObserver(check);
  observer.observe(scroller);
  return observer;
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
      <div className="py-3 text-center text-sm font-medium text-muted-foreground">
        {info.text}
      </div>
    );
  }
  if (info.view.type === CalendarView.Day) {
    return <DayViewHeader />;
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
    info.view.type === CalendarView.Week &&
      cn("calendar-week-slot-lane", TODAY_COLUMN_CLASSES[todayIndex]),
    info.view.type === CalendarView.Day &&
      todayIndex === 0 &&
      "calendar-day-slot-today",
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

function renderNowIndicatorHeaderContent(info: NowIndicatorHeaderInfo) {
  const minutes = String(info.date.getMinutes()).padStart(2, "0");
  return `${toHour12(info.date.getHours())}:${minutes}`;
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
  selectedEventId?: string | null;
};

export function FullCalendar({
  selectedEventId = null,
  ...props
}: FullCalendarProps) {
  return (
    <SelectedEventContext value={selectedEventId}>
      <FullCalendarBody {...props} />
    </SelectedEventContext>
  );
}

function FullCalendarBody({
  className,
  plugins,
  views,
  initialView,
  slotMinHeight = 40,
  datesSet: onDatesSet,
  viewDidMount: onViewDidMount,
  viewWillUnmount: onViewWillUnmount,
  nowIndicatorLineDidMount: onNowIndicatorLineDidMount,
  nowIndicatorLineWillUnmount: onNowIndicatorLineWillUnmount,
  ...opts
}: Omit<FullCalendarProps, "selectedEventId">) {
  const { controller, setCurrentDate, setIsNarrow, viewType } =
    useFullCalendarContext();
  const calendarContainerRef = useRef<HTMLDivElement>(null);
  const [isScrolled, setIsScrolled] = useState(false);
  const [isCalendarReady, setIsCalendarReady] = useState(false);
  const [nowMarker, setNowMarker] = useState<HTMLElement | null>(null);
  const hasInitializedCalendar = useRef(false);
  const initializedViews = useRef(new WeakSet<HTMLElement>());
  const initializingView = useRef<HTMLElement | null>(null);
  const initializationObserver = useRef<ResizeObserver | null>(null);

  const completeInitialization = useCallback(() => {
    hasInitializedCalendar.current = true;
    if (initializingView.current) {
      initializedViews.current.add(initializingView.current);
      initializingView.current = null;
    }
    initializationObserver.current?.disconnect();
    initializationObserver.current = null;
    setIsCalendarReady(true);
  }, []);

  const handleViewDidMount = useCallback(
    (info: ViewDisplayInfo & { el: HTMLElement }) => {
      const scroller = findViewScroller(info.el);
      setIsScrolled((scroller?.scrollTop ?? 0) > 0);
      if (initializedViews.current.has(info.el)) {
        setIsCalendarReady(true);
      } else {
        initializingView.current = info.el;
        if (!hasInitializedCalendar.current) setIsCalendarReady(false);
        if (isTimeGridView(info.view.type)) {
          initializationObserver.current = watchTimeGridReady(
            info.el,
            info.view,
            scroller,
            hasInitializedCalendar.current,
            completeInitialization,
          );
        } else {
          completeInitialization();
        }
      }
      onViewDidMount?.(info);
    },
    [completeInitialization, onViewDidMount],
  );

  const handleViewWillUnmount = useCallback(
    (info: ViewDisplayInfo & { el: HTMLElement }) => {
      initializationObserver.current?.disconnect();
      initializationObserver.current = null;
      if (initializingView.current === info.el) initializingView.current = null;
      onViewWillUnmount?.(info);
    },
    [onViewWillUnmount],
  );

  const handleScroll = useCallback(
    (event: React.UIEvent<HTMLDivElement>) => {
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        target.closest(".calendar-body") &&
        target.scrollHeight > target.clientHeight
      ) {
        setIsScrolled(target.scrollTop > 0);
        if (initializingView.current && target.scrollTop > 0) {
          completeInitialization();
        }
      }
    },
    [completeInitialization],
  );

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

  // Start scrolled to 2 hours before now, clamped to midnight.
  const defaultScrollTime = useMemo(() => {
    const now = Temporal.Now.plainTimeISO();
    return now.hour < 2
      ? "00:00:00"
      : now.subtract({ hours: 2 }).toString({ smallestUnit: "second" });
  }, []);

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

  const handleDatesSet = useCallback(
    (info: DatesSetInfo) => {
      const { calendar } = info.view;
      const nextDate = toPlainDate(calendar, calendar.getDate());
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
          "--calendar-grid-border": "#ddd",
          "--calendar-time-axis-width": "54px",
          "--calendar-today-background":
            "color-mix(in srgb, var(--primary) 10%, var(--background))",
          // v7's numeric slotMinHeight is applied only after layout measurement.
          "--calendar-slot-min-height": `${slotMinHeight}px`,
        } as React.CSSProperties
      }
      className={cn("relative h-full", className)}
      ref={calendarContainerRef}
      data-calendar-scrolled={isScrolled}
      aria-busy={!isCalendarReady}
      onScrollCapture={handleScroll}
    >
      {!isCalendarReady && (
        <div
          role="status"
          className="absolute inset-0 flex items-center justify-center text-sm text-muted-foreground"
        >
          Loading calendar…
        </div>
      )}
      <FullCalendarComponent
        className={isCalendarReady ? undefined : "invisible"}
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
        slotMinHeight={slotMinHeight}
        tableHeaderClass="bg-background"
        tableBodyClass="calendar-body"
        dayHeaderDividerClass="border-b border-(--calendar-grid-border)"
        dayHeaderAlign="start"
        dayHeaderRowClass="calendar-header-row"
        dayHeaderInnerClass="block w-full max-w-full p-0"
        dayHeaderClass={getDayHeaderClass}
        dayHeaderContent={renderDayHeaderContent}
        dayLaneClass={getDayLaneClass}
        dayLaneInnerClass="m-0"
        dayCellClass={getDayCellClass}
        dayCellTopContent={renderDayCellTopContent}
        slotHeaderClass="calendar-slot-header min-h-(--calendar-slot-min-height)! justify-start items-start border-none"
        slotHeaderInnerClass="p-0"
        slotHeaderDividerClass="border-none"
        slotLaneClass={getSlotLaneClass}
        slotHeaderContent={renderSlotHeaderContent}
        nowIndicator
        nowIndicatorHeaderClass="calendar-now-indicator left-2 right-auto -translate-y-[calc(50%-1px)] whitespace-nowrap rounded-full bg-(--fc-now-indicator-color) px-1.5 text-sm text-primary-foreground"
        nowIndicatorHeaderContent={renderNowIndicatorHeaderContent}
        nowIndicatorLineClass="calendar-now-indicator -mt-px border-t-2 border-(--fc-now-indicator-color)"
        nowIndicatorLineContent={renderNowIndicatorLineContent}
        nowIndicatorLineDidMount={handleNowIndicatorLineDidMount}
        nowIndicatorLineWillUnmount={handleNowIndicatorLineWillUnmount}
        nowIndicatorDotClass="calendar-now-indicator -ms-1 -mt-1 size-2 rounded-full bg-(--fc-now-indicator-color)"
        eventColor="var(--card)"
        eventDisplay="block"
        eventContrastColor="var(--card-foreground)"
        eventClass="cursor-pointer select-none focus-visible:outline-2 outline-ring/50"
        columnEventClass="calendar-event calendar-event-card my-[1px] mr-[2px] rounded-sm border border-border bg-(--fc-event-color) text-(--fc-event-contrast-color) shadow hover:bg-accent"
        columnEventInnerClass="h-full p-0"
        eventContent={renderEventContent}
        datesSet={handleDatesSet}
        viewDidMount={handleViewDidMount}
        viewWillUnmount={handleViewWillUnmount}
        {...opts}
      />
      {isCalendarReady && nowMarker && isTimeGridView(viewType) && (
        <FullCalendarNowButton marker={nowMarker} />
      )}
    </div>
  );
}

function WeekHeaderContent({ info }: { info: DayHeaderInfo }) {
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
        <span className="hidden md:inline">{dayName}</span>
        <span className="md:hidden">{dayNameShort}</span>
      </div>
    </div>
  );
}

function MonthEventContent({ info: { event } }: { info: EventDisplayInfo }) {
  const selectedEventId = useContext(SelectedEventContext);
  const isSelected = selectedEventId === event.id;
  const color = useMemo(() => getEventColor(event.title), [event.title]);
  const timeRangeLabel = getEventTimeLabel(event);

  return (
    <div
      data-event-selected={isSelected}
      className="flex min-w-0 items-center gap-1.5 px-1.5 py-1 text-xs"
      title={`${event.title}${timeRangeLabel ? ` · ${timeRangeLabel}` : ""}`}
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
  );
}

function CalendarEventContent({ info: { event } }: { info: EventDisplayInfo }) {
  const selectedEventId = useContext(SelectedEventContext);
  const isSelected = selectedEventId === event.id;
  const color = useMemo(() => getEventColor(event.title), [event.title]);
  const timeRangeLabel = getEventTimeLabel(event);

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
          "border-box w-1.5 shrink-0 translate-0 rounded bg-primary",
          mostTitleLines === 1 ? "h-full" : "h-[min(70%,4rem)]",
          "bg-(--avatar-bg)",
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
