-- Keep staffing, check-ins and handoffs still while they are copied below. The
-- foreign keys need this lock on shift anyway, and check-ins and coverage lock
-- shift first too. Stop the previous server before migrating. Its class saves can
-- write staff before shifts, and would deadlock with this.
LOCK TABLE "shift", "volunteer_to_schedule", "instructor_to_schedule", "shift_attendance", "coverage_request" IN SHARE ROW EXCLUSIVE MODE;
--> statement-breakpoint
CREATE TABLE "instructor_to_shift" (
	"instructor_user_id" uuid NOT NULL,
	"shift_id" uuid NOT NULL,
	CONSTRAINT "pk_instructor_shift" PRIMARY KEY("instructor_user_id","shift_id")
);
--> statement-breakpoint
CREATE TABLE "volunteer_to_shift" (
	"volunteer_user_id" uuid NOT NULL,
	"shift_id" uuid NOT NULL,
	CONSTRAINT "pk_volunteer_shift" PRIMARY KEY("volunteer_user_id","shift_id")
);
--> statement-breakpoint
ALTER TABLE "instructor_to_shift" ADD CONSTRAINT "instructor_to_shift_instructor_user_id_user_id_fk" FOREIGN KEY ("instructor_user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "instructor_to_shift" ADD CONSTRAINT "instructor_to_shift_shift_id_shift_id_fk" FOREIGN KEY ("shift_id") REFERENCES "public"."shift"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "volunteer_to_shift" ADD CONSTRAINT "volunteer_to_shift_volunteer_user_id_volunteer_user_id_fk" FOREIGN KEY ("volunteer_user_id") REFERENCES "public"."volunteer"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "volunteer_to_shift" ADD CONSTRAINT "volunteer_to_shift_shift_id_shift_id_fk" FOREIGN KEY ("shift_id") REFERENCES "public"."shift"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "instructor_to_shift_shift_id_index" ON "instructor_to_shift" USING btree ("shift_id");--> statement-breakpoint
CREATE INDEX "volunteer_to_shift_shift_id_index" ON "volunteer_to_shift" USING btree ("shift_id");--> statement-breakpoint
-- Until now every shift showed its schedule's current staff, so start from that.
-- Anyone removed or added earlier left no record, and this can't recover them.
INSERT INTO "instructor_to_shift" ("instructor_user_id", "shift_id")
SELECT its."instructor_user_id", s."id"
FROM "shift" s
JOIN "instructor_to_schedule" its ON its."schedule_id" = s."schedule_id";
--> statement-breakpoint
-- Attendance is the exception: it proves a volunteer since removed from the
-- schedule was on that shift. Leave out people who were there to cover for
-- someone else, because coverage already puts them on the roster. The status is
-- compared as text because a fresh database adds 'cancelled' in this transaction.
INSERT INTO "volunteer_to_shift" ("volunteer_user_id", "shift_id")
SELECT vts."volunteer_user_id", s."id"
FROM "shift" s
JOIN "volunteer_to_schedule" vts ON vts."schedule_id" = s."schedule_id"
UNION
SELECT a."user_id", a."shift_id"
FROM "shift_attendance" a
WHERE NOT EXISTS (
	SELECT 1 FROM "coverage_request" c
	WHERE c."shift_id" = a."shift_id"
		AND c."covered_by_volunteer_user_id" = a."user_id"
		AND c."status"::text IN ('resolved', 'cancelled')
);
--> statement-breakpoint
-- Staffing edits now withdraw the open requests of anyone who leaves. Do the same
-- for people who left before this, or their shifts could gain an extra volunteer.
UPDATE "coverage_request" c
SET "status" = 'withdrawn', "version" = c."version" + 1
FROM "shift" s
WHERE s."id" = c."shift_id"
	AND c."status" = 'open'
	AND NOT s."canceled"
	AND s."start_at" > now()
	AND NOT EXISTS (
		SELECT 1 FROM "volunteer_to_shift" vts
		WHERE vts."shift_id" = c."shift_id"
			AND vts."volunteer_user_id" = c."requesting_volunteer_user_id"
	);
