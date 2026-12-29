import { AsideLocationFact } from "@/components/aside-location-fact";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import {
  UserRow,
  UserList,
  type UserListItem,
} from "@/components/users/user-list";
import {
  AsideTitle,
  AsideDescription,
  AsideSection,
  AsideSectionHeader,
  AsideSectionTitle,
  AsideSectionCount,
  AsideSectionActions,
  AsideSectionContent,
  AsideFacts,
  AsideFact,
} from "@/components/aside";
import { formatWeekdayDate, formatTimeRange } from "@/lib/date-format";
import {
  isSameTimeZone,
  isTimeZone,
  timeZoneLabel,
  timeZoneSuffix,
} from "@/lib/time-zone";
import { isExpectedAttendee } from "@/models/attendance";
import type { UserStatus } from "@/models/interfaces";
import type { EmbeddedShift, ShiftAttendanceSummary } from "@/models/shift";
import { useAuth } from "@/providers/client-auth-provider";
import { useDisplayTimeZone } from "@/providers/client-time-zone-provider";

type Attendance = ShiftAttendanceSummary["status"];

const attendanceBadges = {
  present: { label: "Checked in", color: "success" },
  late: { label: "Checked in late", color: "warning" },
  absent: { label: "Missed shift", color: "error" },
  excused: { label: "Excused", color: "muted" },
} as const;

function AttendanceBadge({ status }: { status: Attendance }) {
  const { label, color } = attendanceBadges[status];
  return (
    <Badge variant="compact-sm" color={color}>
      {label}
    </Badge>
  );
}

/**
 * Who took over from whom: the covering volunteer, a connector between the
 * avatars, then the volunteer they replaced. Both rows keep the same fields
 * so the pair reads as one assignment changing hands.
 */
function ReplacementRoster({
  cover,
  original,
  attendance,
}: {
  cover: UserListItem;
  original: UserListItem;
  attendance?: Attendance | null;
}) {
  return (
    <ul
      className="flex flex-col"
      aria-label={`${cover.fullName} is covering for ${original.fullName}`}
    >
      <UserRow
        user={cover}
        nameBadge={attendance && <AttendanceBadge status={attendance} />}
        trailing={
          <Badge variant="colored" color="success">
            Covering
          </Badge>
        }
      />
      <li aria-hidden className="flex items-center gap-3">
        <span className="flex w-10 shrink-0 justify-center">
          <span className="h-5 w-px bg-border" />
        </span>
        <span className="text-xs text-muted-foreground">covering for</span>
      </li>
      <UserRow
        user={original}
        trailing={
          <Badge variant="colored" color="muted">
            Replaced
          </Badge>
        }
      />
    </ul>
  );
}

type Person = {
  id: string;
  name: string;
  lastName: string;
  image?: string | null;
  email?: string | null;
};
function fullName(user: Person) {
  return [user.name, user.lastName].join(" ");
}
export function ShiftClassTitle({
  course,
}: {
  course: Pick<
    EmbeddedShift["class"],
    "id" | "name" | "category" | "subcategory"
  >;
}) {
  return (
    <>
      <AsideTitle>
        <Link
          href={{ pathname: "/classes", query: { classId: course.id } }}
          className="group rounded-sm focus-visible:outline-2 focus-visible:outline-ring underline-offset-4 hover:underline focus-visible:underline"
        >
          {course.name}&nbsp;
          <ArrowRight
            aria-hidden
            className="inline-block size-3.5 align-middle [@media(hover:hover)]:opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
          />
        </Link>
      </AsideTitle>
      <AsideDescription>
        {[course.category, course.subcategory].filter(Boolean).join(" · ")}
      </AsideDescription>
    </>
  );
}

export function ShiftFacts({
  shift,
}: {
  shift: Pick<EmbeddedShift, "startAt" | "endAt" | "timeZone"> & {
    class: { location?: string | null; locationType?: string | null };
  };
}) {
  const timeZone = useDisplayTimeZone();
  const day = formatWeekdayDate(shift.startAt, { timeZone });
  // Someone elsewhere still has to match this against the class's own time.
  // An older browser may not know that zone, and then can't convert to it.
  const showClassTime =
    !isSameTimeZone(timeZone, shift.timeZone) && isTimeZone(shift.timeZone);
  const classDay =
    showClassTime &&
    formatWeekdayDate(shift.startAt, { timeZone: shift.timeZone });
  const classTime = showClassTime && (
    <>
      {classDay !== day && `${classDay}, `}
      {formatTimeRange(shift.startAt, shift.endAt, {
        timeZone: shift.timeZone,
      })}
      {` (${timeZoneLabel(shift.timeZone)})`}
    </>
  );
  return (
    <AsideFacts>
      <AsideFact label="Date">{day}</AsideFact>
      <AsideFact label="Time" detail={classTime}>
        {formatTimeRange(shift.startAt, shift.endAt, { timeZone })}
        {showClassTime
          ? ` (${timeZoneLabel(timeZone)})`
          : timeZoneSuffix(timeZone)}
      </AsideFact>
      <AsideLocationFact
        location={shift.class.location}
        locationType={shift.class.locationType}
      />
    </AsideFacts>
  );
}
type Volunteer = Person & {
  status?: UserStatus;
  attendance?: ShiftAttendanceSummary | null;
  coveringFor?: Person;
};
export function ShiftRoster({
  instructors,
  volunteers,
  control,
  replacement,
  finished = false,
}: {
  instructors: Person[];
  volunteers?: Volunteer[];
  control?: ReactNode;
  replacement?: { original: Person; cover: Person };
  finished?: boolean;
}) {
  const { user } = useAuth();
  function item(person: Person) {
    return {
      ...person,
      fullName: fullName(person) + (user?.id === person.id ? " (you)" : ""),
    };
  }
  const roster = volunteers ?? [];
  const replaced = new Set(roster.map((v) => v.coveringFor?.id));
  const current = roster.filter(
    (v) =>
      !replaced.has(v.id) &&
      v.id !== replacement?.original.id &&
      v.id !== replacement?.cover.id,
  );
  function renderVolunteers() {
    if (!volunteers && !replacement) return null;
    const count = volunteers ? current.length + (replacement ? 1 : 0) : 0;
    return (
      <AsideSection>
        <AsideSectionHeader>
          <AsideSectionTitle>Volunteers</AsideSectionTitle>
          {!!count && <AsideSectionCount>{count}</AsideSectionCount>}
          <AsideSectionActions>{control}</AsideSectionActions>
        </AsideSectionHeader>
        <AsideSectionContent>
          {replacement && (
            <ReplacementRoster
              cover={item(replacement.cover)}
              original={item(replacement.original)}
            />
          )}
          {!current.length && !replacement && (
            <p className="text-muted-foreground">No volunteers assigned</p>
          )}
          {current.length > 0 && (
            <ul className="flex flex-col gap-3">
              {current.map((v) => {
                const expected =
                  !v.status ||
                  isExpectedAttendee({
                    status: v.status,
                    attendance: v.attendance,
                  });
                const status = expected
                  ? (v.attendance?.status ??
                    (finished && "attendance" in v ? "absent" : null))
                  : null;
                return v.coveringFor ? (
                  <li key={v.id}>
                    <ReplacementRoster
                      cover={item(v)}
                      original={item(v.coveringFor)}
                      attendance={status}
                    />
                  </li>
                ) : (
                  <UserRow
                    key={v.id}
                    user={item(v)}
                    nameBadge={status && <AttendanceBadge status={status} />}
                  />
                );
              })}
            </ul>
          )}
        </AsideSectionContent>
      </AsideSection>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <AsideSection>
        <AsideSectionHeader>
          <AsideSectionTitle>Instructors</AsideSectionTitle>
          {!!instructors.length && (
            <AsideSectionCount>{instructors.length}</AsideSectionCount>
          )}
        </AsideSectionHeader>
        <AsideSectionContent>
          <UserList
            users={instructors.map(item)}
            emptyLabel="No instructors assigned"
          />
        </AsideSectionContent>
      </AsideSection>
      {renderVolunteers()}
    </div>
  );
}
