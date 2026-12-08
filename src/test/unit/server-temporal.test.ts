import cleanDeep from "clean-deep";
import { pgTable } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import { RRuleTemporal } from "rrule-temporal";
import { NEURON_TIMEZONE } from "@/lib/constants";
import { TemporalInstant } from "@/models/extensions/Instant";
import { instant } from "@/server/db/custom-types";
import {
  formatDate,
  formatTime,
  instantToJSDate,
  jsDateToInstant,
} from "@/server/lib/temporal";
import { superjson } from "@/trpc/superjson";

describe("server native Temporal helpers", () => {
  it("uses Node.js 26 built-in global Temporal", () => {
    expect(Temporal).toBe(globalThis.Temporal);
    expect(typeof new Date().toTemporalInstant).toBe("function");
  });

  it("round-trips JS Date and Temporal.Instant at external boundaries", () => {
    const jsDate = new Date("2026-07-15T18:45:12.345Z");
    const instant = jsDateToInstant(jsDate);

    expect(instant).toBeInstanceOf(Temporal.Instant);
    expect(instant.epochMilliseconds).toBe(jsDate.getTime());

    const roundTripped = instantToJSDate(instant);
    expect(roundTripped).toBeInstanceOf(Date);
    expect(roundTripped.getTime()).toBe(jsDate.getTime());
  });

  it("formats dates and times in America/Vancouver across PST and PDT", () => {
    const pstDate = new Date("2026-01-15T22:30:00.000Z"); // 14:30 PST
    const pdtDate = new Date("2026-07-15T21:30:00.000Z"); // 14:30 PDT

    for (const date of [pstDate, pdtDate]) {
      const instant = jsDateToInstant(date);

      expect(formatDate(instant)).toBe(
        date.toLocaleDateString("en-CA", {
          year: "numeric",
          month: "long",
          day: "numeric",
          timeZone: NEURON_TIMEZONE,
        }),
      );
      expect(formatTime(instant)).toBe(
        date.toLocaleTimeString("en-CA", {
          hour: "numeric",
          minute: "2-digit",
          timeZone: NEURON_TIMEZONE,
        }),
      );
    }
  });

  it("produces native Temporal.ZonedDateTime instances from RRuleTemporal", () => {
    const dtstart = Temporal.PlainDate.from("2026-05-01").toZonedDateTime({
      timeZone: NEURON_TIMEZONE,
      plainTime: Temporal.PlainTime.from("10:00:00"),
    });
    const until = Temporal.PlainDate.from("2026-05-22").toZonedDateTime({
      timeZone: NEURON_TIMEZONE,
      plainTime: Temporal.PlainTime.from("10:00:00"),
    });

    const rule = new RRuleTemporal({
      freq: "WEEKLY",
      byDay: ["FR"],
      interval: 1,
      byHour: [10],
      byMinute: [0],
      bySecond: [0],
      tzid: NEURON_TIMEZONE,
      dtstart,
      until,
    });

    const occurrences = rule.all();
    expect(occurrences.length).toBeGreaterThan(0);
    for (const occ of occurrences) {
      expect(occ).toBeInstanceOf(Temporal.ZonedDateTime);
    }
  });

  it("maps PostgreSQL timestamptz values to and from Temporal.Instant via Drizzle customType", () => {
    const testTable = pgTable("test_temporal", {
      occurredAt: instant("occurred_at").notNull(),
    });
    const col = testTable.occurredAt;

    expect(col.getSQLType()).toBe("timestamp with time zone");

    const value = Temporal.Instant.from("2026-05-10T12:00:00.123456Z");
    expect(col.mapToDriverValue(value)).toBe("2026-05-10T12:00:00.123456Z");

    const sourceDate = new Date("2026-05-10T12:00:00.123Z");
    const fromDate: unknown = col.mapFromDriverValue(sourceDate);
    if (!(fromDate instanceof Temporal.Instant)) {
      throw new Error("Expected Temporal.Instant from Date driver value");
    }
    expect(fromDate.epochMilliseconds).toBe(sourceDate.getTime());

    const fromPgString: unknown = col.mapFromDriverValue(
      "2026-05-10 12:00:00.123456+00",
    );
    if (!(fromPgString instanceof Temporal.Instant)) {
      throw new Error("Expected Temporal.Instant from timestamptz string");
    }
    expect(fromPgString.toString()).toBe("2026-05-10T12:00:00.123456Z");
  });

  it("round-trips Temporal.Instant and Temporal.PlainDate via shared superjson", () => {
    const inst = Temporal.Instant.from("2026-05-10T17:30:00.123456Z");
    const pd = Temporal.PlainDate.from("2026-05-10");

    const serialized = superjson.serialize({
      instant: inst,
      date: pd,
      nested: [inst, pd],
    });
    const deserialized = superjson.deserialize<{
      instant: Temporal.Instant;
      date: Temporal.PlainDate;
      nested: [Temporal.Instant, Temporal.PlainDate];
    }>(serialized);

    expect(deserialized.instant).toBeInstanceOf(Temporal.Instant);
    expect(deserialized.instant.toString()).toBe(inst.toString());
    expect(deserialized.date).toBeInstanceOf(Temporal.PlainDate);
    expect(deserialized.date.toString()).toBe(pd.toString());
    expect(deserialized.nested[0]).toBeInstanceOf(Temporal.Instant);
    expect(deserialized.nested[1]).toBeInstanceOf(Temporal.PlainDate);
  });

  it("preserves Temporal instances in cleanDeep and validates TemporalInstant", () => {
    const inst = Temporal.Instant.from("2026-05-10T17:30:00Z");
    const pd = Temporal.PlainDate.from("2026-05-10");

    const cleaned = cleanDeep(
      { instant: inst, date: pd, omit: undefined, keepNull: null },
      { nullValues: false, emptyStrings: false },
    );

    expect(cleaned.instant).toBe(inst);
    expect(cleaned.date).toBe(pd);
    expect(cleaned.keepNull).toBeNull();
    expect("omit" in cleaned).toBe(false);

    expect(TemporalInstant.safeParse(inst).success).toBe(true);
    expect(TemporalInstant.safeParse(new Date()).success).toBe(false);
    expect(TemporalInstant.safeParse(inst.toString()).success).toBe(false);
  });
});
