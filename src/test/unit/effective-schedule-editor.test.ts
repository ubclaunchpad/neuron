import { randomUUID } from "node:crypto";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { ShiftReviewSummary } from "@/components/classes/review-shifts";
import { ShiftItem } from "@/components/schedule/shift-item";
import { ClassFormProvider } from "@/components/classes/edit/class-form-provider";
import { ClassSchedulesSection } from "@/components/classes/edit/content/class-schedules-sections";
import { ClassEditSchema } from "@/components/classes/edit/schema";
import { classToFormValues } from "@/components/classes/edit/utils";
import {
  scheduleChanges,
  needsEffectiveDate,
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
    localStartTime: "10:00:00",
  },
  volunteers: [],
  instructors: [],
  holidays: [],
  preferredVolunteerCount: 2,
  window: { label: "Current · 2099-09-01 – 2099-12-31", ended: false },
  effectiveStart: undefined,
  effectiveEnd: undefined,
  endedFrom: undefined,
};
const history = {
  ...base,
  id: randomUUID(),
  window: { label: "Ended · 2099-09-01 – 2099-09-30", ended: true },
  endedFrom: "2099-10-01",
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

it("formats dates in chronological order without changing the reviewed payload", () => {
  const cancel = [
    "2027-01-05 · 13:00–14:30 America/Vancouver · Math",
    "2026-12-30 · 10:00–11:00 America/Vancouver · Music · 1 open coverage request",
  ];
  const impact = { cancel: [...cancel], create: [], skipped: [] };
  const html = renderToStaticMarkup(
    createElement(ShiftReviewSummary, { impact }),
  );
  expect(html).toContain(
    "Wednesday, December 30, 2026 · 10–11AM · Music · 1 open coverage request",
  );
  expect(html).toContain("Tuesday, January 5, 2027 · 1–2:30PM · Math");
  expect(html.indexOf("Wednesday")).toBeLessThan(html.indexOf("Tuesday"));
  expect(impact.cancel).toEqual(cancel);
});

it("names each meeting's zone when a review mixes schedules from several", () => {
  const impact = {
    cancel: [
      "2027-01-05 · 13:00–14:30 America/Vancouver · Math",
      "2027-01-06 · 09:00–10:00 Asia/Tokyo · Music",
    ],
    create: [],
    skipped: [],
  };
  const html = renderToStaticMarkup(
    createElement(ShiftReviewSummary, { impact }),
  );
  expect(html).toContain("1–2:30PM Vancouver time · Math");
  expect(html).toContain("9–10AM Tokyo time · Music");
});

it("reviews only affected shifts and explains an empty change", () => {
  const summary = (
    cancel: string[],
    create: string[],
    skipped: string[] = [],
  ) =>
    renderToStaticMarkup(
      createElement(ShiftReviewSummary, {
        impact: { cancel, create, skipped },
      }),
    );
  expect(summary(["Monday"], [])).not.toContain("Create");
  expect(summary([], ["Tuesday"])).not.toContain("Cancel");
  expect(summary(["Monday"], ["Tuesday"])).toContain("Create 1 shift");
  const empty = summary([], [], ["Wednesday"]);
  expect(empty).toContain("No shifts will be created or cancelled");
  expect(empty).toContain("Keep cancelled 1 shift");
});
it("renders the class editor's effective date, one pair of live actions and read-only history", () => {
  const html = renderToStaticMarkup(
    createElement(
      ClassFormProvider,
      {
        initial,
        editingClass: data,
        onSubmit: vi.fn(),
      },
      createElement(ClassSchedulesSection),
    ),
  );
  expect(html).toContain("Effective date for schedule changes");
  expect(html.match(/Edit or replace/g)).toHaveLength(1);
  expect(html.match(/End schedule/g)).toHaveLength(1);
  expect(html).toContain(history.window.label);
  expect(html).not.toContain("Remove schedule");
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
  const values = ClassEditSchema.parse({
    ...initial,
    endedSchedules: [first!.id],
    changeFrom: "2099-10-01",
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
  expect(input.updatedSchedules[0]?.id).toBe(second!.id);
  expect(input.updatedSchedules[0]?.rule).toBeUndefined();
  expect(input.endedSchedules).toEqual([first!.id]);
  expect(input.addedSchedules[0]?.rule).toMatchObject({ weekday: "TU" });
  expect(input.deletedSchedules).toEqual([]);
});
it("requires a cutoff only for changes that alter the schedule window, times or recurrence", () => {
  const values = ClassEditSchema.parse(initial);
  const first = values.schedules[0]!;
  const needsDate = (patch: Partial<typeof first>) =>
    needsEffectiveDate(
      scheduleChanges(initial, {
        ...values,
        schedules: [{ ...first, ...patch }, ...values.schedules.slice(1)],
      }),
    );
  expect(needsDate({ preferredVolunteerCount: 4 })).toBe(false);
  expect(
    needsDate({ holidays: [{ from: "2099-09-01", to: "2099-09-02" }] }),
  ).toBe(false);
  expect(needsDate({ localStartTime: "10:15" })).toBe(true);
  expect(needsDate({ effectiveEnd: "2099-11-01" })).toBe(true);
  expect(
    needsDate({ rule: { type: "weekly", interval: 1, weekday: "TU" } }),
  ).toBe(true);
  expect(
    needsEffectiveDate(
      scheduleChanges(initial, { ...values, endedSchedules: [first.id!] }),
    ),
  ).toBe(true);
  expect(needsDate({ id: undefined })).toBe(true);
});
it("does not convert an unchanged editor round trip into schedule edits", () => {
  expect(
    scheduleChanges(initial, ClassEditSchema.parse(initial)).updatedSchedules,
  ).toEqual([]);
});
it.each([0, 2])(
  "keeps the complete explicit rule with %i live dates and ignores reordering",
  (count) => {
    const dates = ["2099-10-01", "2099-10-08", "2099-10-15"];
    const active = dates.slice(0, count);
    const values = classToFormValues(
      {
        ...data,
        schedules: [
          {
            ...base,
            rule: {
              type: "single",
              localStartTime: base.localStartTime,
              extraDates: dates,
            },
            window: { ...base.window, dates: active },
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
  },
);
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

it("asks for an effective date when only the time zone changes", () => {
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
  expect(needsEffectiveDate(changes)).toBe(true);
});
