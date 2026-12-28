"use client";

import {
  createPreviewCardHandle,
  PreviewCard,
  PreviewCardContent,
  PreviewCardTrigger,
  type PreviewCardActions,
  type PreviewCardHandle,
} from "@/components/ui/preview-card";
import { formatDateRange, formatWeekday } from "@/lib/date-format";
import { isVerticalScroller, scrollToElement } from "@/lib/dom";
import { getEntityAccentColor } from "@/lib/entity-accent";
import { formatTimeRange } from "@/lib/schedule-fmt";
import { DAYS_PER_WEEK } from "@/lib/schedule-window";
import { Temporal } from "@/lib/temporal";
import { cn } from "@/lib/utils";
import type {
  CalendarOptions,
  DatesSetInfo,
  DayCellInfo,
  DayHeaderInfo,
  EventClickInfo,
  EventDisplayInfo,
  MoreLinkInfo,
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
  type ComponentProps,
  type ReactNode,
  type RefObject,
  useCallback,
  useContext,
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import useMeasure from "react-use-measure";
import { CalendarView, FIRST_DAY_OF_WEEK } from "./constants";
import { useFullCalendarContext } from "./fullcalendar-context";
import { FullCalendarNowButton } from "./fullcalendar-now-button";
import "./fullcalendar.css";
import { useDayDrag } from "./use-day-drag";
import { isShadedDay, isTimeGridView, toPlainDate } from "./utils";

const DEFAULT_PLUGINS: PluginInput[] = [dayGridPlugin, timeGridPlugin];

// Context updates the event content without changing FullCalendar options,
// which would rebuild custom views and discard their scroll position.
const SelectedEventContext = createContext<string | null>(null);

// One preview card serves every event; each event is only a trigger for it.
const EventPreviewContext = createContext<PreviewCardHandle<string> | null>(
  null,
);
/** Long enough that moving the mouse across the grid opens nothing. */
const EVENT_PREVIEW_DELAY_MS = 500;

type RevealRequest = { eventId: string; id: number };
const RevealEventContext = createContext<{
  request: RevealRequest | null;
  handledId: RefObject<number>;
} | null>(null);

/** The rows holding one element per day, also matched by fullcalendar.css. */
const DAY_TRACK_SELECTOR =
  ":has(> [role='columnheader']), [role='rowheader'] ~ :has(> [role='cell'])";
const GRID_COLUMN_BORDER =
  "border-l border-(--calendar-grid-border) first:border-l-0";
// Phones trim the gutter and fit the axis to its labels, to leave room for days.
const TIME_AXIS_SIZE_CLASS =
  "[--calendar-time-axis-width:54px] [--calendar-time-gutter:28px] max-md:[--calendar-time-axis-width:40px] max-md:[--calendar-time-gutter:4px]";
// The time axis keeps its own edge while days slide past it. At rest the line
// sits over the first day's left border, so the two never add up to 2px.
const TIME_AXIS_DIVIDER_CLASS =
  "relative z-2 border-none after:pointer-events-none after:absolute after:inset-y-0 after:left-0 after:w-px after:bg-(--calendar-grid-border) after:content-['']";
const TIME_GRID_GUTTER_CLASS = "pl-(--calendar-time-gutter) pr-px";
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
    // FullCalendar fits the events to a one-line link, so the link must not wrap.
    moreLinkClass:
      "mx-1 my-0.5 truncate rounded px-1 py-0.5 text-xs text-muted-foreground hover:bg-accent hover:text-foreground",
    moreLinkInnerClass: "block truncate",
    moreLinkContent: renderMoreLinkContent,
  },
  [CalendarView.Week]: {
    type: "timeGrid",
    className: TIME_GRID_GUTTER_CLASS,
  },
  [CalendarView.Day]: {
    type: "timeGrid",
    className: TIME_GRID_GUTTER_CLASS,
    nowIndicatorDotClass: "hidden!",
  },
};

const toHour12 = (hour: number) => hour % 12 || 12;

function getEventTimeLabel({ start, end, allDay }: EventDisplayInfo["event"]) {
  return start && !allDay ? formatTimeRange(start, end ?? start) : "";
}

/** The width beside the day columns, from the variables that size it. */
function getTimeAxisInset(container: HTMLElement) {
  const style = getComputedStyle(container);
  return ["--calendar-time-axis-width", "--calendar-time-gutter"].reduce(
    (total, name) => total + (parseFloat(style.getPropertyValue(name)) || 0),
    0,
  );
}

/**
 * Names only the days on screen. Without a toolbar, FullCalendar labels the
 * grid with its title, which would otherwise include the spare days.
 */
function getVisibleTitle(visibleDays: number) {
  // Months are zero-based, as in Date.
  return ({
    start,
  }: {
    start: { year: number; month: number; day: number };
  }) => {
    const first = Temporal.PlainDate.from({
      year: start.year,
      month: start.month + 1,
      day: start.day,
    }).add({ days: visibleDays });
    return formatDateRange(first, first.add({ days: visibleDays - 1 }));
  };
}

/**
 * A view range around the current date with a screen of spare days on each
 * side, ready to be dragged in.
 */
function getBufferedRange(visibleDays: number) {
  return (date: Date) => {
    const first = Temporal.PlainDate.from({
      year: date.getFullYear(),
      month: date.getMonth() + 1,
      day: date.getDate(),
    });
    return {
      start: first.subtract({ days: visibleDays }).toString(),
      end: first.add({ days: 2 * visibleDays }).toString(),
    };
  };
}

/** Keeps focus and screen readers out of the days that are off screen. */
function disableBufferDays(container: HTMLElement, visibleDays: number) {
  // FullCalendar counts every rendered day, and the time column.
  container
    .querySelector("[role='table']")
    ?.setAttribute("aria-colcount", String(visibleDays + 1));
  for (const track of container.querySelectorAll(DAY_TRACK_SELECTOR)) {
    Array.from(track.children).forEach((day, index) =>
      day.toggleAttribute(
        "inert",
        index < visibleDays || index >= 2 * visibleDays,
      ),
    );
  }
}

/** The time grid body is the widest vertical scroller in a view. */
function findViewScroller(viewEl: HTMLElement) {
  return Array.from(viewEl.querySelectorAll("div"))
    .filter(isVerticalScroller)
    .sort((a, b) => b.clientWidth - a.clientWidth)[0];
}

function getDayHeaderClass(info: DayHeaderInfo) {
  if (info.view.type === CalendarView.Month) {
    return GRID_COLUMN_BORDER;
  }
  return cn(
    "overflow-hidden",
    GRID_COLUMN_BORDER,
    info.isToday &&
      "relative overflow-visible after:pointer-events-none after:absolute after:-right-px after:-bottom-px after:-left-px after:h-[2px] after:bg-primary after:content-['']",
    // Only the week view shades every other day.
    info.view.type === CalendarView.Week &&
      isShadedDay(toPlainDate(info.view.calendar, info.date)) &&
      "bg-muted",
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
  return <WeekHeaderContent info={info} />;
}

function getDayCellClass(info: DayCellInfo) {
  return cn(
    "border border-(--calendar-grid-border)",
    info.isToday && "bg-primary/10",
    info.isOther && "bg-muted/25",
  );
}

// Narrow month cells show only the count. Screen readers always get the full
// text, which FullCalendar also shortens in small cells.
function renderMoreLinkContent(info: MoreLinkInfo) {
  return (
    <>
      <span aria-hidden className="@xl/calendar:hidden">
        {info.numericText}
      </span>
      <span aria-hidden className="hidden @xl/calendar:inline">
        {info.text}
      </span>
      <span className="sr-only">{info.longText}</span>
    </>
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
  return cn(
    "min-h-(--calendar-slot-min-height)! border-t border-(--calendar-grid-border)",
    info.isMinor && "border-dotted",
  );
}

function renderSlotHeaderContent(info: SlotHeaderInfo) {
  const hour = Math.floor((info.time?.milliseconds ?? 0) / 3_600_000) % 24;

  return (
    <div className="w-(--calendar-time-axis-width) px-2 whitespace-nowrap max-md:px-0 max-md:text-center max-md:text-sm">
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

  const { calendar, currentStart, currentEnd } = info.view;
  const firstDay = toPlainDate(calendar, currentStart);
  const dayIndex = firstDay.until(toPlainDate(calendar, info.date)).days;
  const dayCount = firstDay.until(toPlainDate(calendar, currentEnd)).days;

  return (
    <div
      aria-hidden
      className="pointer-events-none absolute -top-0.5 in-data-[calendar-today=hidden]:hidden border-t-2 border-(--fc-now-indicator-color)/25"
      style={{
        left: `calc(${-dayIndex * 100}% - ${dayIndex}px)`,
        width: `calc(${dayCount * 100}% + ${dayCount - 1}px)`,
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

type FullCalendarProps = Omit<
  CalendarOptions,
  "class" | "className" | "views" | "datesSet"
> & {
  className?: string;
  /** Days shown by the week view. */
  dayCount?: number;
  /** Reports the width shared by a time grid's day columns. */
  onGridWidthChange?: (width: number) => void;
  /** Lets a time grid's days be dragged sideways, and moves the date after. */
  onDayShift?: (days: number) => void;
  selectedEventId?: string | null;
  /** null waits for a selected event's time; undefined keeps the 8 AM default. */
  initialScrollTime?: string | null;
  /**
   * Content for a card that previews an event under the mouse or keyboard
   * focus. The selected event, already open elsewhere, gets no preview.
   */
  renderEventPreview?: (eventId: string) => ReactNode;
};

export function FullCalendar({
  selectedEventId = null,
  eventClick,
  renderEventPreview,
  ...props
}: FullCalendarProps) {
  const [preview] = useState(() => createPreviewCardHandle<string>());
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
        <EventPreviewContext value={renderEventPreview ? preview : null}>
          <FullCalendarBody
            {...props}
            eventClick={eventClick ? handleEventClick : undefined}
          />
        </EventPreviewContext>
      </RevealEventContext>
      {renderEventPreview && (
        <EventPreviewCard
          handle={preview}
          selectedEventId={selectedEventId}
          renderEventPreview={renderEventPreview}
        />
      )}
    </SelectedEventContext>
  );
}

/** The one card, and everything that puts it away from outside the calendar. */
function EventPreviewCard({
  handle,
  selectedEventId,
  renderEventPreview,
}: {
  handle: PreviewCardHandle<string>;
  selectedEventId: string | null;
  renderEventPreview: (eventId: string) => ReactNode;
}) {
  const id = useId();
  const actions = useRef<PreviewCardActions>(null);
  const describedEvent = useRef<Element | null>(null);

  // The side panel and browser history can select the event being previewed,
  // which takes away the trigger the card is placed against. Fading out with
  // nothing to sit beside, it would jump to the corner of the window.
  useLayoutEffect(() => {
    handle.close();
    actions.current?.unmount();
  }, [handle, selectedEventId]);

  // The card is the topmost layer, so it takes Escape before the side panel.
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || !handle.isOpen) return;
      event.stopPropagation();
      handle.close();
    };
    document.addEventListener("keydown", handleKeyDown, { capture: true });
    return () =>
      document.removeEventListener("keydown", handleKeyDown, { capture: true });
  }, [handle]);

  // FullCalendar owns the element that takes focus, so the open card is tied
  // to it by hand. Every way a card opens, moves or closes comes through here.
  const handleOpenChange = (open: boolean, trigger: Element | undefined) => {
    describedEvent.current?.removeAttribute("aria-describedby");
    describedEvent.current = open && trigger ? getEventElement(trigger) : null;
    describedEvent.current?.setAttribute("aria-describedby", id);
  };

  return (
    <PreviewCard
      handle={handle}
      actionsRef={actions}
      onOpenChange={(open, { trigger }) => handleOpenChange(open, trigger)}
    >
      {({ payload }) => {
        const content = payload ? renderEventPreview(payload) : null;
        return (
          content && (
            <PreviewCardContent id={id} side="right" align="start">
              {content}
            </PreviewCardContent>
          )
        );
      }}
    </PreviewCard>
  );
}

/**
 * Makes an event's content a trigger for the shared preview card. Pointer
 * hover reaches it directly; keyboard focus lands on FullCalendar's event
 * element around it, so the calendar opens the card for that. The selected
 * event is no trigger at all, so the card can never open, or wait to open,
 * for an event already open in the side panel.
 */
function EventPreviewTrigger({
  eventId,
  ...props
}: ComponentProps<"div"> & { eventId: string }) {
  const preview = useContext(EventPreviewContext);
  const selectedEventId = useContext(SelectedEventContext);
  if (!preview || selectedEventId === eventId) return <div {...props} />;
  return (
    <PreviewCardTrigger
      handle={preview}
      payload={eventId}
      delay={EVENT_PREVIEW_DELAY_MS}
      closeDelay={100}
      render={<div {...props} />}
    />
  );
}

const PREVIEW_TRIGGER_SELECTOR = "[data-slot='preview-card-trigger']";

/** FullCalendar's own element for an event, which takes keyboard focus. */
function getEventElement(trigger: Element) {
  return trigger.parentElement?.closest("[tabindex], a") ?? null;
}

/**
 * The preview trigger inside a focused event element. A focused grid or
 * scroller also holds triggers, including those of the inert spare days, so
 * only an event's own element counts.
 */
function getFocusedEventTrigger(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return null;
  const trigger = target.querySelector<HTMLElement>(PREVIEW_TRIGGER_SELECTOR);
  if (!trigger?.id || trigger.closest("[inert]")) return null;
  return getEventElement(trigger) === target ? trigger : null;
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
    // Wait out the side panel's 200ms open transition, which can change how
    // many days are shown.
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
  dayCount = DAYS_PER_WEEK,
  onGridWidthChange,
  onDayShift,
  plugins,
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
  const { controller, viewType } = useFullCalendarContext();
  const preview = useContext(EventPreviewContext);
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

  const currentView = viewType ?? initialView;
  const visibleDays = currentView === CalendarView.Day ? 1 : dayCount;
  useDayDrag(calendarContainerRef, {
    enabled: !!onDayShift && isTimeGridView(viewType),
    visibleDays,
    onShift: (days) => onDayShift?.(days),
  });

  // FullCalendar keeps slot lane classes when only the dates change, so the
  // shaded columns are positioned from here.
  const [shading, setShading] = useState({ todayColumn: -1, offset: 0 });
  const handleDatesSet = useCallback((info: DatesSetInfo) => {
    const { calendar } = info.view;
    const firstDay = toPlainDate(calendar, calendar.getDate());
    setShading({
      todayColumn: firstDay.until(Temporal.Now.plainDateISO()).days,
      offset: isShadedDay(firstDay) ? 0 : 1,
    });
  }, []);

  const isTodayVisible =
    shading.todayColumn >= 0 && shading.todayColumn < visibleDays;

  // Rerun on view remounts as well as date changes (which update shading).
  useLayoutEffect(() => {
    if (
      !mountedView ||
      !calendarContainerRef.current ||
      !isTimeGridView(mountedView.view.type)
    )
      return;
    disableBufferDays(calendarContainerRef.current, visibleDays);
  }, [mountedView, shading, visibleDays]);

  // A hovered card stays put while the days scroll or slide under it, so
  // moving them, or pressing anywhere, puts it away. Closing also cancels a
  // card still waiting out its delay, which would otherwise open after a click.
  const closePreview = () => preview?.close();
  // A card for a focused event follows it, including the scroll that brings
  // a tabbed-to event into view.
  const closeHoverPreview = () => {
    const focused = getFocusedEventTrigger(document.activeElement);
    if (!focused?.hasAttribute("data-popup-open")) closePreview();
  };
  // New dates replace the event a card was placed against.
  useEffect(() => preview?.close(), [preview, shading]);

  // Tab's keyup lands on the element it focused. Opening there rather than
  // on focus leaves out focus that a click or the closing side panel hands
  // back to an event.
  const handleKeyUp = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const trigger = event.key === "Tab" && getFocusedEventTrigger(event.target);
    if (trigger) preview?.open(trigger.id);
  };
  const handleBlur = (event: React.FocusEvent<HTMLDivElement>) => {
    if (getFocusedEventTrigger(event.target)) closePreview();
  };

  // Hover only starts as the mouse enters an event, so once a wheel has put a
  // card away, the event left under the mouse needs opening from here.
  const wheelRest = useRef<number | undefined>(undefined);
  const stopWheelRest = () => {
    window.clearTimeout(wheelRest.current);
    wheelRest.current = undefined;
  };
  const startWheelRest = () => {
    stopWheelRest();
    if (!preview) return;
    wheelRest.current = window.setTimeout(() => {
      wheelRest.current = undefined;
      const container = calendarContainerRef.current;
      if (!container || preview.isOpen) return;
      // Days that were swiped can still be gliding into place.
      if (container.style.getPropertyValue("--calendar-drag")) {
        startWheelRest();
        return;
      }
      const trigger = container.querySelector(
        `${PREVIEW_TRIGGER_SELECTOR}:hover`,
      );
      if (trigger) preview.open(trigger.id);
    }, EVENT_PREVIEW_DELAY_MS);
  };

  useEffect(() => () => window.clearTimeout(wheelRest.current), []);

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

  const views = useMemo(
    () => ({
      ...DEFAULT_VIEWS,
      [CalendarView.Week]: {
        ...DEFAULT_VIEWS[CalendarView.Week],
        visibleRange: getBufferedRange(dayCount),
        titleFormat: getVisibleTitle(dayCount),
      },
      [CalendarView.Day]: {
        ...DEFAULT_VIEWS[CalendarView.Day],
        visibleRange: getBufferedRange(1),
        titleFormat: getVisibleTitle(1),
      },
    }),
    [dayCount],
  );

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

  // The callback can change with the date; keep one observer regardless.
  const reportGridWidth = useEffectEvent((width: number) =>
    onGridWidthChange?.(width),
  );
  const reportsGridWidth = !!onGridWidthChange;
  useEffect(() => {
    const container = calendarContainerRef.current;
    if (!container || !reportsGridWidth) return;

    const observer = new ResizeObserver(([entry]) => {
      const width =
        entry?.borderBoxSize[0]?.inlineSize ?? entry?.contentRect.width;
      if (width) reportGridWidth(width - getTimeAxisInset(container));
    });

    observer.observe(container);
    return () => observer.disconnect();
  }, [reportsGridWidth]);

  return (
    <div
      style={
        {
          "--fc-now-indicator-color": "#FF4146",
          "--calendar-grid-border": "#ddd",
          "--calendar-day-count": visibleDays,
          "--calendar-today-column": shading.todayColumn,
          "--calendar-shade-offset": shading.offset,
          "--calendar-today-background":
            "color-mix(in srgb, var(--primary) 10%, var(--background))",
          // v7's numeric slotMinHeight is applied only after layout measurement.
          "--calendar-slot-min-height": `${slotMinHeight}px`,
        } as React.CSSProperties
      }
      className={cn(
        "@container/calendar relative h-full",
        TIME_AXIS_SIZE_CLASS,
        className,
      )}
      ref={calendarContainerRef}
      data-calendar-scrolled={isScrolled}
      data-calendar-view={currentView}
      // In the first column, the now dot moves inside it: the days are
      // clipped at the time column.
      data-calendar-today={
        !isTodayVisible ? "hidden" : shading.todayColumn ? "visible" : "first"
      }
      onScrollCapture={(event) => {
        closeHoverPreview();
        handleScroll(event);
      }}
      // A sideways swipe slides the days without scrolling, which a card
      // could not follow.
      onWheelCapture={({ deltaX, deltaY }) => {
        if (isTimeGridView(viewType) && Math.abs(deltaX) > Math.abs(deltaY))
          closePreview();
        else closeHoverPreview();
        startWheelRest();
      }}
      // Moving to another event starts the wait again, as it does on hover.
      onMouseOver={() => {
        if (wheelRest.current) startWheelRest();
      }}
      onPointerDownCapture={() => {
        closePreview();
        stopWheelRest();
      }}
      onKeyUpCapture={handleKeyUp}
      onBlurCapture={handleBlur}
    >
      <FullCalendarComponent
        controller={controller}
        plugins={mergedPlugins}
        views={views}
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
        dayLaneClass={GRID_COLUMN_BORDER}
        dayLaneInnerClass="m-0"
        dayCellClass={getDayCellClass}
        dayCellTopContent={renderDayCellTopContent}
        slotHeaderClass="min-w-(--calendar-time-axis-width) shrink-0 min-h-(--calendar-slot-min-height)! justify-start items-start border-none"
        slotHeaderInnerClass="p-0"
        slotHeaderDividerClass={TIME_AXIS_DIVIDER_CLASS}
        slotLaneClass={getSlotLaneClass}
        slotLaneDidMount={handleSlotLaneDidMount}
        slotHeaderContent={renderSlotHeaderContent}
        nowIndicator
        nowIndicatorHeaderClass="in-data-[calendar-today=hidden]:hidden [&:not([style])]:invisible left-2 right-auto -translate-y-[calc(50%-1px)] whitespace-nowrap rounded-full bg-(--fc-now-indicator-color) px-1.5 text-sm text-primary-foreground max-md:left-1/2 max-md:-translate-x-1/2 max-md:px-1 max-md:text-xs"
        nowIndicatorHeaderContent={renderNowIndicatorHeaderContent}
        nowIndicatorLineClass="[&:not([style])]:invisible -mt-px border-t-2 border-(--fc-now-indicator-color)"
        nowIndicatorLineContent={renderNowIndicatorLineContent}
        nowIndicatorLineDidMount={handleNowIndicatorLineDidMount}
        nowIndicatorLineWillUnmount={handleNowIndicatorLineWillUnmount}
        nowIndicatorDotClass="[&:not([style])]:invisible -ms-1 in-data-[calendar-today=first]:ms-0 -mt-1 size-2 rounded-full bg-(--fc-now-indicator-color)"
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
        datesSet={handleDatesSet}
        viewDidMount={handleViewDidMount}
        viewWillUnmount={handleViewWillUnmount}
        {...opts}
      />
      {nowMarker && isTodayVisible && isTimeGridView(viewType) && (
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

  return (
    <EventPreviewTrigger
      eventId={event.id}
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
    </EventPreviewTrigger>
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
    <EventPreviewTrigger
      eventId={event.id}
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
    </EventPreviewTrigger>
  );
}
