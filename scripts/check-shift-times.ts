import { buildScheduleRuleFromRRule } from "@/server/services/entity/scheduleRule";
import postgres from "postgres";

/**
 * Lists upcoming shifts that no longer start at their schedule's wall time. A
 * shift keeps the instant it was published with, so one published before a time
 * zone rule changed can be off by an hour. This only reports: volunteers may
 * have planned around either time, so agree on a correction first.
 */
async function main(): Promise<number> {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("Set DATABASE_URL to the database to check.");
    return 2;
  }

  const sql = postgres(url, {
    max: 1,
    connection: { default_transaction_read_only: true },
  });
  try {
    const shifts = await sql<
      {
        id: string;
        className: string;
        date: string;
        startMs: string;
        rrule: string;
      }[]
    >`
      SELECT
        shift.id,
        course.name AS "className",
        shift.date::text AS "date",
        (extract(epoch FROM shift.start_at) * 1000)::bigint::text AS "startMs",
        schedule.rrule
      FROM shift
      JOIN schedule ON schedule.id = shift.schedule_id
      JOIN course ON course.id = shift.class_id
      WHERE NOT shift.canceled AND shift.start_at > now()
      ORDER BY shift.start_at, shift.id
    `;

    const moved = shifts.flatMap((shift) => {
      const rule = buildScheduleRuleFromRRule(shift.rrule);
      const planned = Temporal.PlainDate.from(shift.date).toZonedDateTime({
        timeZone: rule.tzid,
        plainTime: rule.localStartTime,
      });
      const stored = Temporal.Instant.fromEpochMilliseconds(
        Number(shift.startMs),
      ).toZonedDateTimeISO(rule.tzid);
      if (stored.epochMilliseconds === planned.epochMilliseconds) return [];
      return [
        {
          shift: shift.id,
          class: shift.className,
          planned: planned
            .toPlainDateTime()
            .toString({ smallestUnit: "minute" }),
          stored: stored.toPlainDateTime().toString({ smallestUnit: "minute" }),
          zone: rule.tzid,
        },
      ];
    });

    if (moved.length === 0) {
      console.log(
        `All ${shifts.length} upcoming shifts start at their schedule's time.`,
      );
      return 0;
    }
    console.table(moved);
    console.log(
      `${moved.length} of ${shifts.length} upcoming shifts don't start at their schedule's time. Nothing was changed.`,
    );
    return 1;
  } finally {
    await sql.end();
  }
}

process.exitCode = await main();
