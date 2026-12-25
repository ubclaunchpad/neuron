ALTER TABLE "course" ADD COLUMN "revision" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "term" ADD COLUMN "revision" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "schedule" ADD COLUMN "ended_from" date;--> statement-breakpoint
ALTER TABLE "schedule" ADD COLUMN "recurrence_anchor" date;--> statement-breakpoint
ALTER TABLE "schedule" ADD COLUMN "excluded_dates" date[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TYPE "public"."coverage_status" ADD VALUE 'cancelled';
