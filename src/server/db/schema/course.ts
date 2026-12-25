import { LocationType } from "@/models/api/class";
import { instant } from "../custom-types";
import { relations, sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  uuid,
} from "drizzle-orm/pg-core";
import { schedule } from "./schedule";

export const locationType = pgEnum("location_type", LocationType.values);

export const term = pgTable(
  "term",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("term_name").notNull(),
    startDate: date("start_date").notNull(),
    endDate: date("end_date").notNull(),
    revision: integer("revision").notNull().default(0),
    published: boolean("published").notNull().default(false),
  },
  (table) => [
    index().on(table.name),
    check("chk_term_date_ok", sql`${table.endDate} >= ${table.startDate}`),
  ],
);
export type TermDB = typeof term.$inferSelect;

export const termRelations = relations(term, ({ many }) => ({
  courses: many(course),
  blackouts: many(blackout),
}));

export const blackout = pgTable(
  "blackout",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    termId: uuid("term_id").references(() => term.id, { onDelete: "cascade" }),
    scheduleId: uuid("schedule_id").references(() => schedule.id, {
      onDelete: "cascade",
    }),
    startsOn: date("starts_on").notNull(),
    endsOn: date("ends_on").notNull(),
  },
  (table) => [
    index().on(table.termId, table.startsOn, table.endsOn),
    index().on(table.scheduleId, table.startsOn, table.endsOn),
    check(
      "chk_blackout_owner_xor",
      sql`( ${table.termId} IS NOT NULL ) <> ( ${table.scheduleId} IS NOT NULL )`,
    ),
    check(
      "chk_blackout_range_valid",
      sql`${table.endsOn} >= ${table.startsOn}`,
    ),
  ],
);
export type BlackoutDB = typeof blackout.$inferSelect;

export const blackoutRelations = relations(blackout, ({ one }) => ({
  term: one(term, {
    fields: [blackout.termId],
    references: [term.id],
  }),
  schedule: one(schedule, {
    fields: [blackout.scheduleId],
    references: [schedule.id],
  }),
}));

export const course = pgTable(
  "course",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    termId: uuid("term_id")
      .notNull()
      .references(() => term.id, { onDelete: "cascade" }),
    image: text("image"),
    name: text("name").notNull(),
    revision: integer("revision").notNull().default(0),
    published: boolean("published").notNull().default(false),
    description: text("description"),
    location: text("location"),
    locationType: locationType("location_type"),
    category: text("category").notNull(),
    subcategory: text("subcategory"),
    lowerLevel: integer("lower_level"),
    upperLevel: integer("upper_level"),
    createdAt: instant("created_at")
      .notNull()
      .default(sql`now()`),
    updatedAt: instant("updated_at")
      .notNull()
      .default(sql`now()`)
      .$onUpdate(() => sql`now()`),
  },
  (table) => [
    index().on(table.termId),
    index().on(table.name),
    check(
      "chk_lower_level_bounds",
      sql`${table.lowerLevel} IS NULL OR (${table.lowerLevel} >= 1 AND ${table.lowerLevel} <= 4)`,
    ),
    check(
      "chk_upper_level_bounds",
      sql`${table.upperLevel} IS NULL OR (${table.upperLevel} >= 1 AND ${table.upperLevel} <= 4)`,
    ),
    check(
      "chk_levels_both_or_neither",
      sql`(${table.lowerLevel} IS NULL) = (${table.upperLevel} IS NULL)`,
    ),
    check(
      "chk_lower_lte_upper",
      sql`${table.lowerLevel} IS NULL OR ${table.lowerLevel} <= ${table.upperLevel}`,
    ),
  ],
);
export type CourseDB = typeof course.$inferSelect;

export const courseRelations = relations(course, ({ one, many }) => ({
  term: one(term, {
    fields: [course.termId],
    references: [term.id],
  }),
  schedules: many(schedule),
}));
