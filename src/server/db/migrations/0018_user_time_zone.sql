DROP VIEW "public"."vw_instructor_user";--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "time_zone" text;--> statement-breakpoint
CREATE VIEW "public"."vw_instructor_user" AS (select "id", "name", "email", "email_verified", "image", "created_at", "updated_at", "role", "status", "last_name", "time_zone" from "user" where "user"."role" = 'instructor');