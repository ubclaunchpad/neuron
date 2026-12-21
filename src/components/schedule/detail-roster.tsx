import { Check, X } from "lucide-react";
import type { ReactNode } from "react";
import { UserAvatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { UserList, type UserListItem } from "@/components/users/user-list";
import {
  AsideSection,
  AsideFacts,
  AsideFact,
  AsideLocationFact,
} from "@/components/aside";
import {
  formatWeekdayDate,
  formatTimeRange,
  formatDateTime,
} from "@/lib/date-format";
import type {
  EmbeddedShift,
  ShiftCoverageSummary,
  ShiftAttendanceSummary,
} from "@/models/shift";
import { useAuth } from "@/providers/client-auth-provider";

export type Step = {
  title: string;
  detail?: ReactNode;
  state: "done" | "current" | "next" | "stopped";
  /** Short text shown in the marker instead of a state icon. */
  marker?: string;
  trailing?: ReactNode;
  action?: ReactNode;
};

export function Timeline({ steps }: { steps: Step[] }) {
  return (
    <ol aria-label="Progress" className="flex flex-col">
      {steps.map((step, i) => (
        <li key={step.title} className="flex gap-3">
          <div className="flex flex-col items-center">
            <span
              aria-hidden
              className={cn(
                "flex size-6 shrink-0 items-center justify-center rounded-full border text-xs font-semibold",
                step.state === "done" &&
                  "border-primary bg-primary text-primary-foreground",
                step.state === "current" &&
                  "border-2 border-primary bg-background text-primary",
                step.state === "next" && "bg-background text-muted-foreground",
                step.state === "stopped" && "bg-muted text-muted-foreground",
              )}
            >
              {step.marker ??
                (step.state === "done" ? (
                  <Check className="size-3.5" />
                ) : step.state === "stopped" ? (
                  <X className="size-3.5" />
                ) : null)}
            </span>
            {i < steps.length - 1 && (
              <span aria-hidden className="my-1 w-px flex-1 bg-border" />
            )}
          </div>
          <div
            className={cn(
              "flex min-w-0 flex-1 flex-col gap-2",
              i < steps.length - 1 && "pb-4",
            )}
          >
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1 leading-6">
                <span className="sr-only">
                  {
                    {
                      done: "Done: ",
                      current: "Now: ",
                      next: "Next: ",
                      stopped: "Stopped: ",
                    }[step.state]
                  }
                </span>
                <p
                  className={cn(
                    "font-medium",
                    step.state === "stopped" && "text-muted-foreground",
                  )}
                >
                  {step.title}
                </p>
                {step.detail && (
                  <div className="leading-5 text-muted-foreground">
                    {step.detail}
                  </div>
                )}
              </div>
              {step.trailing}
            </div>
            {step.action && <div aria-live="polite">{step.action}</div>}
          </div>
        </li>
      ))}
    </ol>
  );
}

/** One roster row in the UserList layout, with a role badge at the end. */
export function RosterPerson({
  user,
  badge,
}: {
  user: UserListItem;
  badge: ReactNode;
}) {
  return (
    <li className="flex min-w-0 items-center gap-3">
      <UserAvatar
        size="md"
        shape="lg"
        src={user.image}
        fallbackText={user.fullName}
      />
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm leading-5 font-medium">
          {user.fullName}
        </div>
        <div className="truncate text-xs text-muted-foreground">
          {user.email}
        </div>
      </div>
      {badge}
    </li>
  );
}

/**
 * Who took over from whom: the covering volunteer, a connector between the
 * avatars, then the volunteer they replaced. Both rows keep the same fields
 * so the pair reads as one assignment changing hands.
 */
export function ReplacementRoster({
  cover,
  original,
  attendance,
}: {
  cover: UserListItem;
  original: UserListItem;
  attendance?: ReactNode;
}) {
  return (
    <ul
      className="flex flex-col"
      aria-label={`${cover.fullName} is covering for ${original.fullName}`}
    >
      <RosterPerson
        user={cover}
        badge={
          <Badge variant="colored" color="success">
            Covering
          </Badge>
        }
      />
      {attendance && <li className="ml-13">{attendance}</li>}
      <li aria-hidden className="flex items-center gap-3">
        <span className="flex w-10 shrink-0 justify-center">
          <span className="h-5 w-px bg-border" />
        </span>
        <span className="text-xs text-muted-foreground">covering for</span>
      </li>
      <RosterPerson
        user={original}
        badge={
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
export function ShiftFacts({
  shift,
}: {
  shift: Pick<EmbeddedShift, "startAt" | "endAt"> & {
    class: { location?: string | null; locationType?: string | null };
  };
}) {
  return (
    <AsideFacts>
      <AsideFact label="Date">{formatWeekdayDate(shift.startAt)}</AsideFact>
      <AsideFact label="Time">
        {formatTimeRange(shift.startAt, shift.endAt)}
      </AsideFact>
      <AsideLocationFact
        location={shift.class.location}
        locationType={shift.class.locationType}
      />
    </AsideFacts>
  );
}
export function CoverageTimeline({
  request,
  started,
  cancelled,
  reason,
  action,
}: {
  request: ShiftCoverageSummary;
  started: boolean;
  cancelled: boolean;
  reason?: ReactNode;
  action?: ReactNode;
}) {
  const { user } = useAuth();
  const mine = request.requestingVolunteer.id === user?.id;
  const cover = request.coveredByVolunteer;
  const steps: Step[] = [
    {
      title: mine
        ? "You requested coverage"
        : fullName(request.requestingVolunteer) + " requested coverage",
      detail: formatDateTime(request.requestedAt),
      state: "done",
      action: reason,
    },
  ];
  if (request.status === "resolved")
    steps.push({
      title: cover
        ? cover.id === user?.id
          ? "You took this shift"
          : "Covered by " + fullName(cover)
        : "Covered",
      state: "done",
    });
  else if (request.status === "withdrawn")
    steps.push({ title: "Withdrawn", state: "stopped" });
  else if (cancelled || started)
    steps.push({
      title: cancelled ? "Shift cancelled" : "Not covered",
      detail: cancelled
        ? undefined
        : mine
          ? "You’re still on this shift."
          : "The class started without a replacement.",
      state: "stopped",
    });
  else
    steps.push(
      { title: "Waiting for a volunteer", state: "current", action },
      { title: "Covered", state: "next" },
    );
  return <Timeline steps={steps} />;
}
type Volunteer = Person & {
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
  volunteers: Volunteer[];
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
  const current = volunteers.filter(
    (v) =>
      !volunteers.some((other) => other.coveringFor?.id === v.id) &&
      v.id !== replacement?.original.id &&
      v.id !== replacement?.cover.id,
  );
  return (
    <div className="flex flex-col gap-6">
      <AsideSection title="Instructors" count={instructors.length}>
        <UserList
          users={instructors.map(item)}
          emptyLabel="No instructors assigned"
        />
      </AsideSection>
      <AsideSection
        title="Volunteers"
        count={current.length + (replacement ? 1 : 0)}
        trailing={control}
      >
        {replacement && (
          <ReplacementRoster
            cover={item(replacement.cover)}
            original={item(replacement.original)}
          />
        )}
        {!current.length && !replacement && (
          <p className="text-muted-foreground">No volunteers assigned</p>
        )}
        {current.map((v) => {
          const status =
            v.attendance?.status ??
            (finished && "attendance" in v ? "absent" : null);
          const badge = status && (
            <Badge
              variant="colored"
              color={
                status === "late"
                  ? "warning"
                  : status === "absent"
                    ? "error"
                    : status === "excused"
                      ? "muted"
                      : "success"
              }
            >
              {
                {
                  late: "Checked in late",
                  absent: "Missed shift",
                  present: "Checked in",
                  excused: "Excused",
                }[status]
              }
            </Badge>
          );
          return v.coveringFor ? (
            <ReplacementRoster
              key={v.id}
              cover={item(v)}
              original={item(v.coveringFor)}
              attendance={badge}
            />
          ) : (
            <ul key={v.id}>
              <RosterPerson user={item(v)} badge={badge} />
            </ul>
          );
        })}
      </AsideSection>
    </div>
  );
}
