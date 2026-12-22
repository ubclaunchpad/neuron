-- DROP INDEX needs ACCESS EXCLUSIVE on shift. Take it first so an in-flight
-- shift transaction can finish its writes before we lock dependent tables.
-- Upgrading the lock at the end can deadlock with that transaction.
LOCK TABLE shift IN ACCESS EXCLUSIVE MODE;
--> statement-breakpoint
LOCK TABLE shift_attendance, coverage_request, notification IN SHARE ROW EXCLUSIVE MODE;
--> statement-breakpoint
-- Include the surviving row itself so records can be combined across the whole group.
-- Combine into a live shift whenever any duplicate is live (remaining canceled only
-- if every duplicate was canceled), preferring the shift with the most recorded
-- check-ins and activity.
CREATE TEMP TABLE shift_dedup ON COMMIT DROP AS
SELECT s.id AS shift_id,
       first_value(s.id) OVER (
         PARTITION BY s.schedule_id, s.date
         ORDER BY s.canceled,
           (SELECT count(*) FROM shift_attendance a WHERE a.shift_id = s.id AND a.checked_in_at IS NOT NULL) DESC,
           (
             (SELECT count(*) FROM shift_attendance a WHERE a.shift_id = s.id)
             + (SELECT count(*) FROM coverage_request c WHERE c.shift_id = s.id AND c.status <> 'withdrawn')
           ) DESC,
           s.id
       ) AS survivor
FROM shift s
JOIN (
  SELECT schedule_id, date FROM shift
  GROUP BY schedule_id, date HAVING count(*) > 1
) duplicates USING (schedule_id, date);
--> statement-breakpoint
-- Keep one record per volunteer, preferring a recorded check-in, then the
-- survivor's attendance. The other shifts' rows cascade on deletion.
INSERT INTO shift_attendance (shift_id, user_id, status, checked_in_at, minutes_worked)
SELECT DISTINCT ON (d.survivor, a.user_id)
       d.survivor, a.user_id, a.status, a.checked_in_at, a.minutes_worked
FROM shift_attendance a JOIN shift_dedup d USING (shift_id)
ORDER BY d.survivor, a.user_id, a.checked_in_at IS NULL,
         a.shift_id <> d.survivor, a.checked_in_at, a.shift_id
ON CONFLICT (shift_id, user_id) DO UPDATE
SET status = EXCLUDED.status, checked_in_at = EXCLUDED.checked_in_at,
    minutes_worked = EXCLUDED.minutes_worked;
--> statement-breakpoint
-- Withdraw competing requests before moving them to respect the partial
-- unique index. Keep resolved coverage ahead of open requests.
WITH ranked AS (
  SELECT c.id, row_number() OVER (
    PARTITION BY d.survivor, c.requesting_volunteer_user_id
    ORDER BY c.status = 'resolved' DESC, c.shift_id = d.survivor DESC, c.requested_at, c.id
  ) AS priority
  FROM coverage_request c JOIN shift_dedup d USING (shift_id)
  WHERE c.status <> 'withdrawn'
)
UPDATE coverage_request c
SET status = 'withdrawn', covered_by_volunteer_user_id = NULL, version = version + 1
FROM ranked r WHERE c.id = r.id AND r.priority > 1;
--> statement-breakpoint
UPDATE coverage_request c SET shift_id = d.survivor
FROM shift_dedup d WHERE c.shift_id = d.shift_id AND d.shift_id <> d.survivor;
--> statement-breakpoint
-- Stored schedule links also embed the shift ID. Leave event keys intact.
UPDATE notification n
SET source_id = d.survivor,
    link_url = replace(n.link_url, 'shiftId=' || d.shift_id, 'shiftId=' || d.survivor)
FROM shift_dedup d WHERE n.source_type = 'shift' AND n.source_id = d.shift_id AND d.shift_id <> d.survivor;
--> statement-breakpoint
DELETE FROM shift s USING shift_dedup d WHERE s.id = d.shift_id AND d.shift_id <> d.survivor;
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_shift_schedule_date" ON "shift" USING btree ("schedule_id","date");
--> statement-breakpoint
DROP INDEX IF EXISTS "idx_shift_slot";
