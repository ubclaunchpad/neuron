-- Drop the view first: queries through it lock the view before volunteer, so
-- locking volunteer first could deadlock with them.
DROP VIEW "public"."vw_volunteer_user";--> statement-breakpoint
-- DROP COLUMN needs ACCESS EXCLUSIVE on volunteer. Take it now, like 0014:
-- adding the foreign key would otherwise take a weaker lock that has to be
-- upgraded at the end, which can deadlock with in-flight volunteer queries.
LOCK TABLE "volunteer" IN ACCESS EXCLUSIVE MODE;
--> statement-breakpoint
LOCK TABLE "term" IN SHARE ROW EXCLUSIVE MODE;
--> statement-breakpoint
CREATE TABLE "volunteer_availability" (
	"volunteer_user_id" uuid NOT NULL,
	"term_id" uuid NOT NULL,
	"slots" bit(336) NOT NULL,
	"hours_per_week" integer,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pk_volunteer_availability" PRIMARY KEY("volunteer_user_id","term_id"),
	CONSTRAINT "chk_availability_hours_per_week" CHECK ("volunteer_availability"."hours_per_week" >= 0)
);
--> statement-breakpoint
ALTER TABLE "volunteer_availability" ADD CONSTRAINT "volunteer_availability_volunteer_user_id_volunteer_user_id_fk" FOREIGN KEY ("volunteer_user_id") REFERENCES "public"."volunteer"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "volunteer_availability" ADD CONSTRAINT "volunteer_availability_term_id_term_id_fk" FOREIGN KEY ("term_id") REFERENCES "public"."term"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "volunteer_availability_term_id_index" ON "volunteer_availability" USING btree ("term_id");--> statement-breakpoint
-- Carry existing hours into the published term in progress, else the latest
-- one that has started, so every volunteer is asked about the next term and
-- offered these hours as a starting point. A running term wins over a shorter
-- one that started later and has ended. Before any term has started, they go
-- into the next one.
-- All-zero slots were the column default, not an answer, so they are left out.
-- The old form saved a blank as 0 hours and never allowed negatives, so
-- neither is a real limit: both become "no limit".
DO $$
DECLARE
	today date := (now() AT TIME ZONE 'America/Vancouver')::date;
	target uuid;
BEGIN
	IF NOT EXISTS (SELECT 1 FROM "volunteer" WHERE position(B'1' IN "availability") > 0) THEN
		RETURN;
	END IF;

	SELECT "id" INTO target
	FROM "term"
	ORDER BY
		"published" DESC,
		CASE
			WHEN "start_date" <= today AND "end_date" >= today THEN 0
			WHEN "start_date" <= today THEN 1
			ELSE 2
		END,
		CASE WHEN "start_date" <= today THEN "start_date" END DESC NULLS LAST,
		CASE WHEN "start_date" > today THEN "start_date" END ASC NULLS LAST,
		"end_date" DESC,
		"id"
	LIMIT 1;

	IF target IS NULL THEN
		-- Migrations run when the app starts, so the term can't be made in the app.
		RAISE EXCEPTION 'Volunteers have saved availability but there is no term to keep it in. Add a row to "term" directly in the database, then start the app again.';
	END IF;

	INSERT INTO "volunteer_availability" ("volunteer_user_id", "term_id", "slots", "hours_per_week")
	SELECT "user_id", target, "availability", CASE WHEN "preferred_time_commitment_hours" > 0 THEN "preferred_time_commitment_hours" END
	FROM "volunteer"
	WHERE position(B'1' IN "availability") > 0;
END $$;--> statement-breakpoint
ALTER TABLE "volunteer" DROP COLUMN "availability";--> statement-breakpoint
ALTER TABLE "volunteer" DROP COLUMN "preferred_time_commitment_hours";--> statement-breakpoint
CREATE VIEW "public"."vw_volunteer_user" AS (select "user"."id", "user"."name", "user"."last_name", "user"."email", "user"."status", "user"."created_at", "user"."updated_at", "user"."email_verified", "user"."image", "user"."role", "volunteer"."preferred_name", "volunteer"."bio", "volunteer"."pronouns", "volunteer"."phone_number", "volunteer"."city", "volunteer"."province" from "user" inner join "volunteer" on "volunteer"."user_id" = "user"."id" where "user"."role" = 'volunteer');