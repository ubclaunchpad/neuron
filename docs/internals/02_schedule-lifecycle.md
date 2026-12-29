# Schedule lifecycle

A draft schedule describes a plan. After publication, changing when a class meets has consequences
for individual shifts. Keep the [shift identities](./01_architecture.md#publication-and-identity)
that attendance, coverage and notifications already use.

## Drafts and publication

A weekday can be a schedule of its own. If a draft changes from Monday, Wednesday and Friday to
Tuesday and Thursday, remove the three old schedules and save the two new ones. Removing a draft
schedule also removes its staffing and holidays. There are no shifts to cancel or notices to send.
An unexpected draft with real shifts needs protection from timing changes, holiday edits and
cascading deletion. Its metadata and assignments can still be corrected.

[Publication](../../src/server/services/entity/classService.ts) resolves each missing bound from
the term independently. Validate the resulting pair both when editing the term and when publishing.
A schedule starting August 15 and inheriting August 31 becomes invalid if the term ends July 31.
The reverse problem occurs when a term starts after a custom end. A valid range with every
meeting excluded by holidays can still publish.

The [occurrence rules](../../src/server/services/entity/scheduleRule.ts) include both bounds and
exclude holidays from either calendar. Explicit dates are exactly the listed dates within those
bounds, counted once each. The yearly rule used to store them must never invent anniversaries.

## Checking an existing calendar

Before rollout, look for future meetings on a holiday or outside the schedule’s inclusive
bounds. Each missing bound inherits its own term date. Review any rows with an administrator
before making changes. Publishing again preserves existing shifts.

```sql
SELECT c.id AS class_id, s.id AS schedule_id, m.id AS shift_id, m.date
FROM shift m
JOIN schedule s ON s.id = m.schedule_id
JOIN course c ON c.id = s.course_id
JOIN term t ON t.id = c.term_id
WHERE c.published AND NOT m.canceled AND m.start_at > now()
  AND (
    m.date NOT BETWEEN coalesce(s.effective_start, t.start_date)
                   AND coalesce(s.effective_end, t.end_date)
    OR EXISTS (
      SELECT 1 FROM blackout b
      WHERE (b.term_id = t.id OR b.schedule_id = s.id)
        AND m.date BETWEEN b.starts_on AND b.ends_on
    )
  )
ORDER BY m.date, m.id;
```

Separately, a term start edited after publication may have shifted the pattern of a schedule
that repeats every few weeks. This second query lists candidates with an inherited start.
Include cancelled meetings when finding the first date because cancelling a meeting does
not move the following weeks.
Compare the stored dates with the proposed dates in the preview before saving a time change.
If the weeks differ, confirm the intended pattern with the administrator.

```sql
SELECT s.id, t.start_date, min(m.date) AS first_meeting, s.rrule
FROM schedule s
JOIN course c ON c.id = s.course_id
JOIN term t ON t.id = c.term_id
JOIN shift m ON m.schedule_id = s.id
WHERE c.published AND s.effective_start IS NULL
  AND s.rrule LIKE '%FREQ=WEEKLY%'
  AND substring(s.rrule FROM 'INTERVAL=([0-9]+)')::integer > 1
GROUP BY s.id, t.start_date
HAVING bool_or(NOT m.canceled AND m.start_at > now());
```

### When time zone rules change

A shift keeps the instant it was published with. If a government changes its clocks afterwards,
new shifts follow the new rule and existing ones stay put, an hour from their schedule's wall time.
Explicit dates are stored as instants too. Reading a rule back
[compares each one with the start time](../../src/server/services/entity/scheduleRule.ts), so a class
near midnight stays on its planned day.

Agree on a correction with the program before moving any of them. Volunteers may have planned
around the time they were shown. Moving a start also affects reminders, coverage matching and
the notices people should receive, so a bare `UPDATE` is not enough.

### When the clocks change

In a zone that changes its clocks, one night a year skips an hour and another repeats one. A meeting
that starts or ends in that hour has no single instant, so drafts and published edits
[refuse it](../../src/server/services/entity/scheduleRule.ts) and name the day. A holiday on that day
lets the rest of the schedule through. Extending a term can bring such a night into a saved draft,
which then fails to publish. Vancouver no longer changes its clocks.

## Replacing or ending a schedule

One save uses one effective date, today or later in the [scheduling zone](./00_glossary.md#time-zones).
Each schedule applies that date in its own zone. Suppose a published class moves
from Monday, Wednesday and Friday to Tuesday and Thursday on October 1. End the three old
schedules and add two independent ones in the same save. September 30 still belongs to the old
plan. Each new schedule gets the staffing and holidays entered for it. There is no reliable way
to infer which weekday inherited which volunteers.

Changing one schedule's recurrence or wall times creates a successor. It inherits the
schedule's staffing, preferred count and holidays with the submitted edits applied.
[Merge partial edits](../../src/server/services/entity/scheduleEdit.ts) against the saved values.
Changing only the start time keeps the old end time. Preserve the recurrence anchor when the
pattern stays the same. Otherwise a time change in an off week could move every subsequent
meeting by a week.

Changing only the last day keeps the same schedule. Choose an effective date on or before the
first day being removed or added. Shortening cancels just the live shifts after the new last day.
Extending generates only the additional days, using both calendars and the original recurrence
anchor. Previously cancelled dates stay cancelled even if a later extension covers them again.
Custom bounds may extend beyond the term, as they can in a draft.

When a schedule is replaced, the [old schedule](../../src/server/db/schema/schedule.ts) retains its original inclusive bounds.
Its separate stop date is exclusive. Stopping a schedule before its first meeting leaves an empty
window without inverting the range. An ending alone creates no successor. To change a pending
replacement, edit the upcoming version. A replacement must start within its predecessor's range.
To start earlier, explicitly end the pending version and add an independent schedule.

Only displaced live shifts from the cutoff onward can be cancelled. Compare start instants to
decide whether today's meeting has started. A live shift that has already started blocks an ending
on that date, and a proposed new shift must start in the future. The
[review](../../src/server/services/entity/scheduleChanges.ts) shows each future shift's open
requests, accepted handoffs and attendance. An admin can confirm the change even with activity.
A new check-in or handoff after the preview requires another review.

## Cancellations and holidays

[Cancellation](../../src/server/services/entity/shiftService.ts) keeps the meeting and its
attendance, including early check-ins. It changes open and resolved coverage to `cancelled`,
preserves the requester and any covering volunteer, and increments the request version.
The shift lock covers these changes and their notification jobs in one transaction.
Withdrawn requests stay withdrawn. If a volunteer withdrew a request and tried again, show
the cancelled request ahead of the earlier withdrawal. A replacement starts with its own
roster and no attendance or coverage. A volunteer needing coverage makes a new request.

Capture existing cancellations before cancelling the shifts displaced by a replacement. Suppose
October 8 was already cancelled and October 15 was still scheduled. Moving the class from 10 AM
to 11 AM should create a new October 15 shift and keep October 8 cancelled. Copying every
cancelled date after the edit would suppress both. Carry the October 8 exclusion forward through
later replacements, even if an intermediate rule skips that date.

[Term dates](../../src/server/services/entity/termService.ts) are fixed once any class in the
term is published, even when the term is hidden. Both holiday calendars remain editable. Adding
or extending a holiday cancels affected future shifts and leaves started shifts intact. Removing
a holiday never backfills a published schedule or reverses a cancellation. New schedules and
future publications use the current calendars. Save new holidays starting before a replacement
cutoff separately so the old schedule also observes them.

## Staffing and history

Metadata, staffing and preferred counts can change without rewriting recurrence or duration.
Compare the meaning of the submitted rule before replacing it. Reordering explicit dates or
resubmitting an unchanged time must leave the stored rule intact.

A schedule holds the current staff. [Each shift](../../src/server/db/schema/shift.ts) keeps its own
copy of the volunteers and instructors planned for it. We chose this over effective dates on
assignments because published shifts are already rows with their own exceptions.

[A staffing edit](../../src/server/services/entity/shiftService.ts) updates the shifts that have yet
to start when it saves, and emails the affected volunteers.

- **Started and cancelled shifts** keep the staff they had.
- **Early attendance** keeps a removed volunteer on that shift only.
- **Accepted coverage** stands, even if the requester leaves or returns.
- **Open coverage requests** are withdrawn when the requester leaves. The edit may already have
  replaced them.
- **Deleting an instructor** is refused once one of their shifts has started or been cancelled,
  because it would erase them from it. Deactivate the account instead.
- **Replacement schedules** staff their own new shifts. Displaced shifts keep the old staff.

The [effective roster](../../src/server/services/entity/shiftQueries.ts) is the planned volunteers
with accepted coverage applied. Access, check-in, shift notices and coverage conflicts use it.
Class notices, assignment emails and invitations to cover follow the schedule's current staff.

Staffing history from before migration `0017` is lost. Its
[backfill](../../src/server/db/migrations/0017_shift_staffing.sql) copies current staff to every
existing shift, adds volunteers whose attendance shows they were there, and withdraws open requests
on upcoming shifts from people who had left. Stop the old server first. Its saves would leave shifts
without staff or deadlock with the migration. Rolling the app back leaves the same gap.

When a visible schedule is replaced, continuing volunteers get the effective date and
cancelled meetings in their assignment email. They do not get the general cancellation
summary again in the app. Instructors and admins receive one summary for the displaced
meetings. Newly assigned instructors, or continuing instructors when no meetings were
displaced, get an email listing new shifts if there are any.

Adding a visible schedule or extending its last day emails assigned instructors and
volunteers when there are new meetings. A volunteer added in the same save gets a single
assignment email. A later cancellation can remove dates from a pending extension email.
See the [delivery tests](../../src/test/integration/schedule-assignment-notification-job.test.ts).

Ending or shortening a schedule sends one summary per affected schedule to its staff and
admins. Ending Monday, Wednesday and Friday can produce three summaries even if twelve
meetings are cancelled.

For replacements, endings and shorter schedules, each cancelled meeting with coverage or
early attendance also sends a date-specific notice to its participants. This reaches both
sides of a handoff even when the substitute has no schedule assignment.
Direct participants always get email. Admins monitoring other people's schedules can opt out.
Holidays and manual cancellations keep individual shift notices.
A hidden term creates no cancellation notices, including when the same save publishes it. See the
[delivery checks](./01_architecture.md#work-after-commit).

Published classes and terms containing them retain their history. End schedules to stop future
meetings or unpublish a term to hide it. See the [lifecycle tests](../../src/test/integration/effective-schedules.test.ts)
for boundary cases and the [transaction rules](./01_architecture.md#lock-order-and-activity) for
concurrent edits.
