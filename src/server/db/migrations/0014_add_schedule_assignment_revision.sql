CREATE TABLE "schedule_assignment_revision" (
	"schedule_id" uuid NOT NULL,
	"volunteer_user_id" uuid NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pk_schedule_assignment_revision" PRIMARY KEY("schedule_id","volunteer_user_id")
);
--> statement-breakpoint
ALTER TABLE "schedule_assignment_revision" ADD CONSTRAINT "schedule_assignment_revision_schedule_id_schedule_id_fk" FOREIGN KEY ("schedule_id") REFERENCES "public"."schedule"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_assignment_revision" ADD CONSTRAINT "schedule_assignment_revision_volunteer_user_id_volunteer_user_id_fk" FOREIGN KEY ("volunteer_user_id") REFERENCES "public"."volunteer"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "schedule_assignment_revision_volunteer_user_id_index" ON "schedule_assignment_revision" USING btree ("volunteer_user_id");