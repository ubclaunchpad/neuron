import { readFileSync } from "node:fs";
import { MigrationsFolder } from "@/server/db/migration-config";
import { describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { getTestDb } from "../test-db";

describe("effective schedules", () => {
  const db = getTestDb();
  it("migrates populated legacy rows without changing the original schedule", async () => {
    const migration = readFileSync(
      `${MigrationsFolder}/0015_effective_schedules.sql`,
      "utf8",
    );
    await db.transaction(async (tx) => {
      for (const table of ["course", "schedule", "term"]) {
        await tx.execute(
          sql.raw(`create temporary table "${table}" (id int) on commit drop`),
        );
        await tx.execute(sql.raw(`insert into "${table}" values (1)`));
      }
      await tx.execute(
        sql`create type pg_temp.coverage_status as enum ('open','withdrawn','resolved')`,
      );
      for (const statement of migration.split("--> statement-breakpoint"))
        await tx.execute(
          sql.raw(
            statement.replace(
              '"public"."coverage_status"',
              "pg_temp.coverage_status",
            ),
          ),
        );
      const labels = await tx.execute(
        sql`select enumlabel from pg_enum where enumtypid='pg_temp.coverage_status'::regtype order by enumsortorder`,
      );
      expect(labels.map((r) => r.enumlabel)).toEqual([
        "open",
        "withdrawn",
        "resolved",
        "cancelled",
      ]);
      const [row] = await tx.execute(
        sql`select s.id, s.ended_from, s.recurrence_anchor,cardinality(s.excluded_dates) as exclusions,c.revision as class_version,t.revision as term_version from schedule s,course c,term t`,
      );
      expect(row).toEqual({
        id: 1,
        ended_from: null,
        recurrence_anchor: null,
        exclusions: 0,
        class_version: 0,
        term_version: 0,
      });
    });
  });
});
