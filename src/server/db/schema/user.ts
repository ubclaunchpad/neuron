import { AVAILABILITY_SLOTS } from "@/constants";
import { Role, UserStatus } from "@/models/interfaces";
import { instant } from "../custom-types";
import { eq, relations, sql } from "drizzle-orm";
import {
  bit,
  boolean,
  check,
  index,
  integer,
  pgEnum,
  pgTable,
  pgView,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { account, appInvitation, session } from "./auth";
import { course, term } from "./course";
import { notification, notificationPreference } from "./notification";
import { instructorToSchedule, volunteerToSchedule } from "./schedule";
import { coverageRequest } from "./shift";

export const role = pgEnum("role", Role.values);
export const status = pgEnum("status", UserStatus.values);

export const user = pgTable(
  "user",
  {
    // Required Better-Auth fields
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    email: text("email").notNull().unique(),
    emailVerified: boolean("email_verified").notNull().default(false),
    image: text("image"),
    // Kept on Drizzle timestamp() because Better Auth's adapter reads/writes JS Date.
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => sql`now()`)
      .notNull(),

    // Additional fields
    role: role("role").notNull(),
    status: status("status").notNull().default(UserStatus.unverified),
    lastName: text("last_name").notNull(),
    // IANA name chosen in settings. Null follows the browser.
    timeZone: text("time_zone"),
  },
  (table) => [
    uniqueIndex("uq_user_email_normalized").on(
      sql`lower(btrim(${table.email}, ${sql.raw("U&'\\0009\\000A\\000B\\000C\\000D\\0020\\00A0\\1680\\2000\\2001\\2002\\2003\\2004\\2005\\2006\\2007\\2008\\2009\\200A\\2028\\2029\\202F\\205F\\3000\\FEFF'")}))`,
    ),
    index("idx_user_role").on(table.role),
    index("idx_user_status").on(table.status),
    index("idx_user_created_at").on(table.createdAt),
  ],
);
export type UserDB = typeof user.$inferSelect;

export const userRelations = relations(user, ({ one, many }) => ({
  volunteerProfile: one(volunteer, {
    fields: [user.id],
    references: [volunteer.userId],
  }),
  sessions: many(session),
  accounts: many(account),
  appInvitations: many(appInvitation),
  notifications: many(notification, {
    relationName: "notificationRecipient",
  }),
  actedNotifications: many(notification, {
    relationName: "notificationActor",
  }),
  notificationPreferences: many(notificationPreference),
  instructorSchedules: many(instructorToSchedule),
}));

export const volunteer = pgTable(
  "volunteer",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => user.id, { onDelete: "cascade" }),
    preferredName: text("preferred_name"),
    bio: text("bio"),
    pronouns: text("pronouns"),
    phoneNumber: text("phone_number"),
    city: text("city"),
    province: text("province"),
  },
  (table) => [
    index("idx_volunteer_city").on(table.city),
    index("idx_volunteer_province").on(table.province),
  ],
);
export type VolunteerProfileDB = typeof volunteer.$inferSelect;

export const volunteerRelations = relations(volunteer, ({ one, many }) => ({
  user: one(user, {
    fields: [volunteer.userId],
    references: [user.id],
  }),
  availabilities: many(volunteerAvailability),
  coursePreferences: many(coursePreference),
  schedules: many(volunteerToSchedule),
  requestedCoverages: many(coverageRequest, {
    relationName: "coverageRequester",
  }),
  coveredCoverages: many(coverageRequest, {
    relationName: "coverageCoverer",
  }),
}));

/** A volunteer's answer for one term. No row means they have not answered;
 * a row with every slot off means they are not volunteering that term. */
export const volunteerAvailability = pgTable(
  "volunteer_availability",
  {
    volunteerUserId: uuid("volunteer_user_id")
      .notNull()
      .references(() => volunteer.userId, { onDelete: "cascade" }),
    termId: uuid("term_id")
      .notNull()
      .references(() => term.id, { onDelete: "cascade" }),
    slots: bit("slots", { dimensions: AVAILABILITY_SLOTS }).notNull(),
    hoursPerWeek: integer("hours_per_week"),
    updatedAt: instant("updated_at")
      .notNull()
      .default(sql`now()`)
      .$onUpdate(() => sql`now()`),
  },
  (table) => [
    primaryKey({
      name: "pk_volunteer_availability",
      columns: [table.volunteerUserId, table.termId],
    }),
    index().on(table.termId),
    check("chk_availability_hours_per_week", sql`${table.hoursPerWeek} >= 0`),
  ],
);
export type VolunteerAvailabilityDB = typeof volunteerAvailability.$inferSelect;

export const volunteerAvailabilityRelations = relations(
  volunteerAvailability,
  ({ one }) => ({
    volunteer: one(volunteer, {
      fields: [volunteerAvailability.volunteerUserId],
      references: [volunteer.userId],
    }),
    term: one(term, {
      fields: [volunteerAvailability.termId],
      references: [term.id],
    }),
  }),
);

export const coursePreference = pgTable(
  "course_preference",
  {
    volunteerUserId: uuid("volunteer_user_id")
      .notNull()
      .references(() => volunteer.userId, { onDelete: "cascade" }),
    courseId: uuid("course_id")
      .notNull()
      .references(() => course.id, { onDelete: "cascade" }),
    createdAt: instant("created_at")
      .default(sql`now()`)
      .notNull(),
  },
  (table) => [
    primaryKey({
      name: "pk_course_preferences",
      columns: [table.volunteerUserId, table.courseId],
    }),
  ],
);
export type CoursePreferenceDB = typeof coursePreference.$inferSelect;

export const coursePreferenceRelations = relations(
  coursePreference,
  ({ one }) => ({
    volunteer: one(volunteer, {
      fields: [coursePreference.volunteerUserId],
      references: [volunteer.userId],
    }),
    course: one(course, {
      fields: [coursePreference.courseId],
      references: [course.id],
    }),
  }),
);

export const volunteerUserView = pgView("vw_volunteer_user").as((qb) =>
  qb
    .select({
      id: user.id,
      name: user.name,
      lastName: user.lastName,
      email: user.email,
      status: user.status,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
      emailVerified: user.emailVerified,
      image: user.image,
      role: user.role,
      preferredName: volunteer.preferredName,
      bio: volunteer.bio,
      pronouns: volunteer.pronouns,
      phoneNumber: volunteer.phoneNumber,
      city: volunteer.city,
      province: volunteer.province,
    })
    .from(user)
    .innerJoin(volunteer, eq(volunteer.userId, user.id))
    .where(eq(user.role, "volunteer")),
);
export type VolunteerUserViewDB = typeof volunteerUserView.$inferSelect;

export const instructorUserView = pgView("vw_instructor_user").as((qb) =>
  qb.select().from(user).where(eq(user.role, "instructor")),
);
export type InstructorUserViewDB = typeof instructorUserView.$inferSelect;
