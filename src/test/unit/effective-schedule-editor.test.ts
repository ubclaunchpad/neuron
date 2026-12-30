import { randomUUID } from "node:crypto";
import cleanDeep from "clean-deep";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import {
  describeCoverage,
  describeShiftChange,
  ShiftReviewSummary,
} from "@/components/classes/review-shifts";
import { ShiftItem } from "@/components/schedule/shift-item";
import { ClassFormProvider } from "@/components/classes/edit/class-form-provider";
import { ClassSchedulesSection } from "@/components/classes/edit/content/class-schedules-sections";
import { ClassEditSchema } from "@/components/classes/edit/schema";
import { classToFormValues } from "@/components/classes/edit/utils";
import {
  isScheduleEdited,
  scheduleChanges,
  scheduleTimeEdit,
  settleTimeAfter,
  startOfCopy,
} from "@/components/classes/edit/schedule-changes";
import { TermFormProvider } from "@/components/classes/list/content/term-form/term-form-provider";
import { TermForm } from "@/components/classes/list/content/term-form/content/term-form";
import {
  termEditState,
  toFormValues,
} from "@/components/classes/list/content/term-form/schema";
import { UpdateClass } from "@/models/api/class";
import { UpdateTermInput } from "@/models/api/term";
import { NEURON_TIMEZONE } from "@/lib/constants";
import {
  ShiftImpact,
  WeekdayEnum,
  type ShiftChange,
  type Weekday,
} from "@/models/api/schedule";
import { expandScheduleOccurrences } from "@/server/services/entity/scheduleRule";
import type { SingleClass } from "@/models/class";

vi.mock("@/providers/client-auth-provider", () => ({
  useAuth: () => ({ user: { role: "admin" } }),
}));
vi.mock("@/providers/client-time-zone-provider", () => ({
  useDisplayTimeZone: () => "America/Vancouver",
}));
vi.mock("@/components/schedule/schedule-page-context", async () => ({
  SchedulePageContext: (await import("react")).createContext(null),
}));
vi.mock("@/trpc/client", () => ({
  clientApi: { term: { byId: { useQuery: () => ({}) } } },
}));

const term = {
  id: randomUUID(),
  revision: 2,
  name: "Fall",
  startDate: "2099-09-01",
  endDate: "2099-12-31",
  published: false,
  hasPublishedClasses: true,
  holidays: [],
};
const base = {
  id: randomUUID(),
  localStartTime: "10:00:00",
  localEndTime: "11:00:00",
  tzid: NEURON_TIMEZONE,
  rule: {
    type: "weekly" as const,
    weekday: "MO" as const,
    interval: 1,
  },
  volunteers: [],
  instructors: [],
  holidays: [],
  preferredVolunteerCount: 2,
  upcoming: {
    next: { date: "2099-10-05", start: "10:00:00", end: "11:00:00" },
    later: { date: "2099-10-19", start: "09:00:00", end: "10:00:00" },
    dates: ["2099-10-05", "2099-10-12", "2099-10-19"],
  },
  until: undefined,
  ended: false,
  effectiveStart: undefined,
  effectiveEnd: undefined,
};
const history = {
  ...base,
  id: randomUUID(),
  upcoming: { next: undefined, later: undefined, dates: [] },
  until: "2099-09-28",
  ended: true,
};
const data: SingleClass = {
  id: randomUUID(),
  termId: term.id,
  name: "Math",
  category: "Literacy",
  published: true,
  location: undefined,
  locationType: undefined,
  image: undefined,
  description: undefined,
  lowerLevel: null,
  upperLevel: null,
  subcategory: undefined,
  revision: 1,
  createdAt: Temporal.Now.instant(),
  updatedAt: Temporal.Now.instant(),
  schedules: [base, history],
};
const initial = classToFormValues(data, null);
it("uses the new revision after unpublish without changing editable fields", () => {
  const published = { ...term, published: true };
  const refreshed = { ...term, revision: 3 };
  expect(termEditState(published, refreshed)).toEqual({
    initial: toFormValues(published),
    revision: refreshed.revision,
  });
});

it("keeps the original revision and holidays after a competing calendar edit", () => {
  const holiday = {
    id: randomUUID(),
    startsOn: "2099-10-01",
    endsOn: "2099-10-01",
  };
  const original = { ...term, holidays: [holiday] };
  const refreshed = {
    ...original,
    revision: 3,
    holidays: [{ ...holiday, endsOn: "2099-10-02" }],
  };
  expect(termEditState(original, refreshed)).toEqual({
    initial: toFormValues(original),
    revision: original.revision,
  });
});

const shiftOn = (
  date: string,
  activity: Partial<ShiftChange["shifts"][number]> = {},
) => ({ date, openRequests: 0, coveredBy: [], attendance: 0, ...activity });

it("sums up each change in one line", () => {
  const dates = ["2027-01-25", "2027-02-01", "2027-03-22"].map((d) =>
    shiftOn(d),
  );
  const time = { start: "09:00:00", end: "10:00:00" };
  const describe = (change: Omit<ShiftChange, "label">) =>
    describeShiftChange({ label: "Mondays weekly, 8–9AM", ...change });
  expect(describe({ kind: "move", time, shifts: dates })).toBe(
    "3 shifts will move to 9–10AM, Jan 25 to Mar 22",
  );
  expect(describe({ kind: "move", time, shifts: dates.slice(0, 1) })).toBe(
    "Mon, Jan 25 will move to 9–10AM",
  );
  expect(describe({ kind: "cancel", shifts: dates })).toBe(
    "3 shifts will be cancelled, Jan 25 to Mar 22",
  );
  expect(describe({ kind: "create", time, shifts: dates })).toBe(
    "3 shifts will be added, Jan 25 to Mar 22",
  );
  // Two days a season apart aren't a range.
  expect(describe({ kind: "cancel", shifts: [dates[0]!, dates[2]!] })).toBe(
    "2 shifts will be cancelled, Jan 25 and Mar 22",
  );
  // One holiday, two schedules of the same class.
  expect(describe({ kind: "cancel", shifts: [dates[0]!, dates[0]!] })).toBe(
    "2 shifts on Mon, Jan 25 will be cancelled",
  );
});

it("names the zone once, or on each schedule when they differ", () => {
  const change = (label: string, timeZone?: string): ShiftChange => ({
    kind: "cancel",
    label,
    timeZone,
    shifts: [shiftOn("2027-02-08")],
  });
  const review = (...changes: ShiftChange[]) =>
    renderToStaticMarkup(
      createElement(ShiftReviewSummary, {
        impact: { changes, activity: [], notifies: false },
      }),
    );
  const vancouver = change("Mondays weekly, 1–2:30PM", NEURON_TIMEZONE);
  expect(review(vancouver)).toContain("Times are in Vancouver time.");
  const mixed = review(
    vancouver,
    change("Mondays weekly, 9–10AM", "Asia/Tokyo"),
  );
  expect(mixed).toContain("1–2:30PM Vancouver time");
  expect(mixed).toContain("9–10AM Tokyo time");
  expect(mixed).not.toContain("Times are in");
  // A term holiday names classes, not times.
  expect(review(change("Math"))).not.toContain("time");
});

it("names the people whose coverage a change affects", () => {
  const change = {
    kind: "move" as const,
    label: "Mondays",
    shifts: [
      shiftOn("2027-02-08", { coveredBy: ["Priya Shah"] }),
      shiftOn("2027-02-22"),
    ],
  };
  expect(describeCoverage(change)).toBe(
    "Priya Shah is covering Feb 8. They stay on at the new time. Check that they can still make it.",
  );
  expect(
    describeCoverage({
      ...change,
      kind: "cancel",
      shifts: [
        ...change.shifts,
        shiftOn("2027-03-01", { coveredBy: ["Ben Carter", "Priya Shah"] }),
      ],
    }),
  ).toBe(
    "Priya Shah is covering Feb 8 and Mar 1. Ben Carter is covering Mar 1. That coverage is cancelled too.",
  );
  expect(
    describeCoverage({ ...change, shifts: [shiftOn("2027-02-22")] }),
  ).toBeUndefined();
});

/** As the tRPC client cleans every input. */
const cleanInput = (input: object) =>
  cleanDeep(input, { nullValues: false, emptyStrings: false });

it("reads back a review that the browser sent without its empty lists", () => {
  const change = {
    kind: "cancel" as const,
    label: "Mondays",
    shifts: [shiftOn("2027-02-08")],
  };
  for (const impact of [
    { changes: [change], activity: [], notifies: true },
    { changes: [], activity: [], notifies: false },
  ])
    expect(ShiftImpact.parse(cleanInput(impact))).toEqual(impact);
});

it("mentions requests, check-ins and emails only when there are some", () => {
  const summary = (
    shift: ReturnType<typeof shiftOn>,
    notifies: boolean,
    kind: ShiftChange["kind"] = "cancel",
  ) =>
    renderToStaticMarkup(
      createElement(ShiftReviewSummary, {
        impact: {
          activity: [],
          notifies,
          changes: [{ kind, label: "Math", shifts: [shift] }],
        },
      }),
    );
  const busy = shiftOn("2027-03-01", { openRequests: 1, attendance: 1 });
  expect(summary(busy, true)).toContain(
    "The coverage request for Mar 1 closes. Check-ins for Mar 1 stay on record.",
  );
  expect(summary(busy, true)).toContain("get an email");
  expect(summary(busy, true)).toContain("can’t be restored");
  // A moved shift's request stays open, and nobody hears about a hidden term.
  const quiet = summary(busy, false, "move");
  expect(quiet).toContain("Check-ins for Mar 1 carry over to the new time.");
  for (const text of ["request", "stay on record", "get an email", "restored"])
    expect(quiet).not.toContain(text);
});

function renderSchedules(values = initial) {
  return renderToStaticMarkup(
    createElement(
      ClassFormProvider,
      { initial: values, editingClass: data, onSubmit: vi.fn() },
      createElement(ClassSchedulesSection),
    ),
  );
}

it("shows one line per published schedule and no actions for one that ended", () => {
  const html = renderSchedules();
  expect(html.match(/Mondays weekly, 10–11AM/g)).toHaveLength(2);
  expect(html).toContain("Next on Mon, Oct 5");
  expect(html).toContain("No shifts left · Until Sep 28");
  // A planned change stays out of the list until it starts.
  expect(html).not.toContain("9–10AM");
  expect(html).not.toContain("Edited");
  expect(html).not.toContain("Remove schedule");
  const buttons = (label: string) =>
    html.match(new RegExp(`<button[^>]*aria-label="${label}"[^>]*>`, "g"))!;
  for (const label of ["Cancel remaining shifts", "Edit schedule"])
    expect(buttons(label).map((b) => b.includes("disabled="))).toEqual([
      false,
      true,
    ]);
  expect(
    buttons("Duplicate schedule").some((b) => b.includes("disabled=")),
  ).toBe(false);
});

it("renders term protections even when the term itself is hidden", () => {
  const html = renderToStaticMarkup(
    createElement(
      TermFormProvider,
      {
        initial: toFormValues(term),
        editing: true,
        termId: term.id,
        submitting: false,
        onSubmit: vi.fn(),
      },
      createElement(TermForm, { termData: term }),
    ),
  );
  expect(html).toContain("Published classes");
  expect(html).toContain("cancels affected future shifts");
  expect(html).not.toContain("Delete term");
  expect(html).toContain("disabled");
});
it("submits parsed changes by ID after reordering and never deletes published rows", () => {
  const [first, second] = initial.schedules;
  const ending = { id: first!.id!, after: undefined };
  const values = ClassEditSchema.parse({
    ...initial,
    endedSchedules: [ending],
    schedules: [
      { ...second, localStartTime: "09:45" },
      { ...first, preferredVolunteerCount: 3 },
      {
        ...first,
        id: undefined,
        rule: { type: "weekly", interval: "1", weekday: "TU" },
      },
    ],
  });
  const input = UpdateClass.parse({
    id: data.id,
    revision: data.revision,
    ...scheduleChanges(initial, values),
  });
  expect(input.updatedSchedules).toHaveLength(1);
  expect(input.updatedSchedules[0]).toMatchObject({
    id: second!.id,
    localStartTime: Temporal.PlainTime.from("09:45"),
    localEndTime: Temporal.PlainTime.from("11:00"),
  });
  expect(input.updatedSchedules[0]?.rule).toBeUndefined();
  expect(input.endedSchedules).toEqual([ending]);
  expect(input.addedSchedules[0]?.rule).toMatchObject({ weekday: "TU" });
  expect(input.deletedSchedules).toEqual([]);
});

it("sends a new time, the day it starts after and staffing", () => {
  const values = ClassEditSchema.parse(initial);
  const [first, ...rest] = values.schedules as [
    (typeof values.schedules)[number],
    ...typeof values.schedules,
  ];
  const id = first.id!;
  const changes = (patch: Partial<typeof first>, after?: string) =>
    scheduleChanges(initial, {
      ...values,
      endedSchedules: after ? [{ id, after }] : [],
      schedules: [{ ...first, ...patch }, ...rest],
    }).updatedSchedules[0];
  const time = { localStartTime: "09:00:00", localEndTime: "10:00:00" };

  expect(changes(time)).toMatchObject({ ...time, timeAfter: undefined });
  expect(changes({ ...time, timeAfter: "2099-10-05" })).toMatchObject({
    ...time,
    timeAfter: "2099-10-05",
  });
  // The current time from a later day on undoes a planned change.
  expect(changes({ timeAfter: "2099-10-12" })).toMatchObject({
    localStartTime: "10:00:00",
    localEndTime: "11:00:00",
    timeAfter: "2099-10-12",
  });
  expect(changes({ preferredVolunteerCount: 4 })).toMatchObject({
    preferredVolunteerCount: 4,
    localStartTime: undefined,
    timeAfter: undefined,
  });
  // A schedule that keeps some shifts can still change. One that doesn't can't.
  expect(changes(time, "2099-10-12")).toMatchObject(time);
  expect(
    scheduleChanges(initial, {
      ...values,
      endedSchedules: [{ id, reason: "Studio closed" }],
      schedules: [{ ...first, ...time }, ...rest],
    }),
  ).toMatchObject({
    endedSchedules: [{ id, reason: "Studio closed" }],
    updatedSchedules: [],
  });
});

it("settles which shifts a new time leaves alone", () => {
  const meeting = (date: string, hour: number) => ({
    date,
    start: `${hour}:00:00`,
    end: `${hour + 1}:00:00`,
  });
  const upcoming = {
    next: meeting("2099-10-05", 10),
    later: meeting("2099-10-19", 12),
    dates: ["2099-10-05", "2099-10-12", "2099-10-19", "2099-10-26"],
  };
  const current = { localStartTime: "10:00", localEndTime: "11:00" };
  const moved = { localStartTime: "09:00", localEndTime: "10:00" };
  const settle = (
    values: typeof current & { timeAfter?: string },
    from: Parameters<typeof settleTimeAfter>[0] = upcoming,
  ) => settleTimeAfter(from, values);

  expect(settle(moved)).toBeUndefined();
  // Any day works, not only one it meets on.
  expect(settle({ ...moved, timeAfter: "2099-10-07" })).toBe("2099-10-07");
  // Every shift comes after this one, the same as leaving it empty.
  expect(settle({ ...moved, timeAfter: "2099-10-04" })).toBeUndefined();
  // Changing the time back leaves nothing for the date to apply to.
  expect(settle({ ...current, timeAfter: "2099-10-07" })).toBeUndefined();
  // Unless it holds off the change planned for the 19th.
  expect(settle({ ...current, timeAfter: "2099-10-12" })).toBe("2099-10-12");
  expect(
    settle(
      { ...current, timeAfter: "2099-10-12" },
      { ...upcoming, later: undefined },
    ),
  ).toBeUndefined();
});

it("describes an unsaved time change the way it will be saved", () => {
  const [first] = initial.schedules;
  const describe = (
    patch: Partial<NonNullable<typeof first>>,
    ending?: { id: string; after?: string },
  ) => scheduleTimeEdit(base, { ...first!, ...patch }, ending).description;
  // Native time inputs leave out the seconds.
  const time = { localStartTime: "09:00", localEndTime: "10:00" };
  expect(describe({})).toBeUndefined();
  expect(describe({ localStartTime: "10:00" })).toBeUndefined();
  expect(describe(time)).toBe("Moves all remaining shifts to 9–10AM");
  expect(describe({ ...time, timeAfter: "2099-10-07" })).toBe(
    "Moves shifts after Wed, Oct 7 to 9–10AM",
  );
  expect(describe({ timeAfter: "2099-10-12" })).toBe(
    "Keeps 10–11AM after Mon, Oct 12",
  );
  expect(describe(time, { id: base.id })).toBeUndefined();
  expect(
    describe(
      { ...time, timeAfter: "2099-10-13" },
      { id: base.id, after: "2099-10-15" },
    ),
  ).toBeUndefined();
});

it("sets a new time aside while its shifts are being cancelled", () => {
  const [first] = initial.schedules;
  const pending = {
    ...first!,
    localStartTime: "09:00",
    localEndTime: "10:00",
    timeAfter: "2099-10-07",
  };
  const cancelsMoved = { id: base.id, after: "2099-10-07" };
  const open = (ending?: typeof cancelsMoved) =>
    scheduleTimeEdit(base, pending, ending);

  // The new time still applies to the shift on the 12th.
  expect(open().initial).toBe(pending);
  expect(open({ ...cancelsMoved, after: "2099-10-13" }).initial).toBe(pending);

  const edit = open(cancelsMoved);
  const opened = edit.initial;
  expect(edit.upcoming?.dates).toEqual(["2099-10-05"]);
  expect(edit.upcoming?.later).toBeUndefined();
  expect(edit.description).toBeUndefined();
  expect(open().undo).toEqual(first);
  expect(opened).toEqual(first);
  // Editing staffing keeps it for when the cancellation is undone.
  const staffed = { ...opened, preferredVolunteerCount: "3" };
  expect(edit.apply(staffed)).toEqual({
    ...pending,
    preferredVolunteerCount: "3",
  });
  // Another time replaces it.
  const retimed = { ...opened, localStartTime: "08:00" };
  expect(edit.apply(retimed)).toBe(retimed);
  // Clearing a time the form did show is not the same as hiding it.
  expect(open().apply(first!)).toBe(first);
});

it.each([2, 3])(
  "keeps the weeks of a copied every-%i-week schedule",
  (interval) => {
    const termStart = "2027-01-06";
    const termEnd = "2027-04-30";
    const tzid = NEURON_TIMEZONE;
    const meetings = (weekday: Weekday, from: string) =>
      expandScheduleOccurrences(
        { type: "weekly", weekday, interval, tzid, localStartTime: "10:00:00" },
        from,
        termEnd,
        [],
      ).map(String);
    const weekdays = WeekdayEnum.options;
    for (const weekday of weekdays) {
      const original = meetings(weekday, termStart);
      const rule = {
        type: "weekly" as const,
        weekday,
        interval: `${interval}`,
      };
      for (let day = -14; day <= 42; day++) {
        const today = Temporal.PlainDate.from(termStart)
          .add({ days: day })
          .toString();
        const next = original.find((date) => date >= today);
        // All that is left to go by once the rest was cancelled, if it ever met.
        const last = original.filter((date) => date < today).at(-1);
        for (const [meetsOn, term] of [
          [next, termStart],
          [last, termStart],
          // The term can still be loading.
          [next, undefined],
          [last, undefined],
        ]) {
          if (!meetsOn && !term) continue;
          const start = startOfCopy(
            { ...initial.schedules[0]!, rule },
            { meetsOn, termStart: term, today },
          );
          const first = today < termStart ? termStart : today;
          // The copy can be moved to another day before it is saved.
          for (const other of term ? weekdays : [weekday])
            expect(meetings(other, start ?? first)).toEqual(
              meetings(other, "2027-01-04").filter((date) => date >= first),
            );
        }
      }
    }
  },
);

it("starts a copy no earlier than today and keeps a later start", () => {
  const schedule = initial.schedules[0]!;
  const dates = { meetsOn: "2027-01-11", today: "2027-01-08" };
  const start = (effectiveStart?: string, termStart?: string) =>
    startOfCopy({ ...schedule, effectiveStart }, { ...dates, termStart });
  // Weekly schedules meet every week, so there is nothing to wait for.
  expect(start(undefined, "2027-01-04")).toBeUndefined();
  expect(start("2027-01-05", "2027-01-04")).toBeUndefined();
  expect(start("2027-02-01", "2027-01-04")).toBe("2027-02-01");
  // The copy follows a term that hasn't begun, as the original does.
  expect(start(undefined, "2027-02-01")).toBeUndefined();
});

it("marks a schedule as edited by value, not by how the form spells it", () => {
  const [first] = initial.schedules;
  expect(
    isScheduleEdited(first!, {
      ...first!,
      localStartTime: "10:00",
      preferredVolunteerCount: "2",
    }),
  ).toBe(false);
  expect(
    isScheduleEdited(first!, { ...first!, preferredVolunteerCount: "3" }),
  ).toBe(true);
});

it("does not convert an unchanged editor round trip into schedule edits", () => {
  expect(
    scheduleChanges(initial, ClassEditSchema.parse(initial)).updatedSchedules,
  ).toEqual([]);
});
it("ignores reordered dates and holidays and shortened times", () => {
  const dates = ["2099-10-01", "2099-10-08", "2099-10-15"];
  const values = classToFormValues(
    {
      ...data,
      schedules: [
        {
          ...base,
          rule: { type: "single", extraDates: dates },
          holidays: [
            { from: "2099-09-01", to: "2099-09-01" },
            { from: "2099-09-15", to: "2099-09-16" },
          ],
        },
      ],
    },
    null,
  );
  expect(values.schedules[0]?.rule).toMatchObject({ extraDates: dates });
  const parsed = ClassEditSchema.parse(values);
  const slot = parsed.schedules[0]!;
  slot.localStartTime = "10:00";
  slot.localEndTime = "11:00";
  slot.holidays.reverse();
  if (slot.rule.type === "single") slot.rule.extraDates.reverse();
  expect(scheduleChanges(values, parsed).updatedSchedules).toEqual([]);
});
it("still removes a draft's last holiday once the browser has cleaned the request", () => {
  const holiday = { from: "2099-10-01", to: "2099-10-01" };
  const draft = classToFormValues(
    {
      ...data,
      published: false,
      schedules: [{ ...base, upcoming: undefined, holidays: [holiday] }],
    },
    null,
  );
  const sent = (holidays: (typeof holiday)[]) => {
    const values = ClassEditSchema.parse(draft);
    values.schedules[0]!.holidays = holidays;
    return UpdateClass.parse(
      cleanInput({ id: data.id, ...scheduleChanges(draft, values) }),
    ).updatedSchedules[0]?.holidays;
  };
  const other = { from: "2099-10-08", to: "2099-10-08" };
  expect(sent([])).toBeNull();
  expect(sent([other])).toEqual([other]);
});

it("rejects injected IDs on new schedules and value-only holiday ranges", () => {
  const day = "2099-10-01";
  expect(
    UpdateTermInput.safeParse({
      id: term.id,
      name: "Fall",
      addedHolidays: [{ id: randomUUID(), startsOn: day, endsOn: day }],
    }).success,
  ).toBe(false);
  expect(
    UpdateClass.safeParse({
      id: data.id,
      updatedSchedules: [
        { id: base.id, holidays: [{ id: randomUUID(), from: day, to: day }] },
      ],
    }).success,
  ).toBe(false);
});

it("renders only the live replacement when a cached row is cancelled", () => {
  const startAt = Temporal.Instant.from("2099-10-01T17:00Z");
  for (const canceled of [true, false]) {
    const html = renderToStaticMarkup(
      createElement(ShiftItem, {
        shift: {
          id: randomUUID(),
          className: "Math",
          classDescription: undefined,
          date: "2099-10-01",
          startAt,
          endAt: startAt.add({ hours: 1 }),
          termPublished: true,
          canceled,
          status: canceled ? "cancelled" : "scheduled",
        },
      }),
    );
    if (canceled) expect(html).toBe("");
    else expect(html).toContain("Open Math");
  }
});

it("sends a time zone change without repeating the times", () => {
  const values = ClassEditSchema.parse({
    ...initial,
    schedules: initial.schedules.map((s) =>
      s.id === base.id ? { ...s, tzid: "America/Toronto" } : s,
    ),
  });
  const changes = scheduleChanges(initial, values);
  expect(changes.updatedSchedules).toMatchObject([
    { id: base.id, tzid: "America/Toronto", localStartTime: undefined },
  ]);
});
