CREATE TABLE "notification_event" (
	"event_key" text PRIMARY KEY NOT NULL,
	"type" text NOT NULL,
	"processed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
INSERT INTO "notification_event" ("event_key", "type", "processed_at")
SELECT
	regexp_replace("idempotency_key", ':[^:]*$', '') AS "event_key",
	min("type") AS "type",
	min("created_at") AS "processed_at"
FROM "notification"
WHERE "idempotency_key" IS NOT NULL
GROUP BY regexp_replace("idempotency_key", ':[^:]*$', '')
ON CONFLICT ("event_key") DO NOTHING;
--> statement-breakpoint
ALTER TABLE "coverage_request" ADD COLUMN "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
CREATE INDEX "idx_shift_end" ON "shift" USING btree ("end_at") WHERE not "shift"."canceled";