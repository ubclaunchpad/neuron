"use client";

import { useState, type ReactNode } from "react";
import { Check, Pencil } from "lucide-react";
import { AsideListField } from "@/components/aside";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { UserList, type UserListItem } from "@/components/users/user-list";
import { volunteersNeeded } from "@/lib/class-staffing";
import { VolunteerAssignmentEditor } from "./volunteer-assignment-editor";
import { useStaffing } from "./staffing-provider";
import { useHighlightStaffing } from "./use-highlight-staffing";

/**
 * Read-only roster that turns into the assignment editor on click, so staffing
 * can be edited in place without leaving the class.
 */
export function VolunteersField({
  scheduleId,
  fallbackUsers,
  focusedShiftId,
}: {
  scheduleId: string;
  fallbackUsers: UserListItem[];
  /** Shift clicked in the calendar or on a card chip; picks which shift's availability to use. */
  focusedShiftId: string | null;
}) {
  const staffing = useStaffing();
  const [highlight] = useHighlightStaffing();
  const scheduleShifts =
    staffing?.shifts.filter((shift) => shift.scheduleId === scheduleId) ?? [];
  const focused = scheduleShifts.find((shift) => shift.id === focusedShiftId);
  // Always starts closed; editing is an explicit click.
  const [open, setOpen] = useState(false);

  const shift = focused ?? scheduleShifts[0];
  if (!staffing || !shift)
    return (
      <AsideListField label="Volunteers">
        <UserList users={fallbackUsers} emptyLabel="No volunteers assigned" />
      </AsideListField>
    );

  const assignedIds = staffing.assignments[scheduleId] ?? [];
  const assigned = staffing.volunteers
    .filter((volunteer) => assignedIds.includes(volunteer.id))
    .map((volunteer) => ({
      id: volunteer.id,
      fullName: volunteer.name,
      email: volunteer.email,
      image: volunteer.image,
    }));
  const needed = volunteersNeeded(shift, staffing.assignments);

  const count = (
    <span className="text-sm tabular-nums text-muted-foreground">
      {assignedIds.length}/{shift.preferredCount}
    </span>
  );
  const badge = (
    <Badge variant="colored" color={needed ? "warning" : "success"}>
      {needed ? (
        `${needed} needed`
      ) : (
        <>
          <Check /> Staffed
        </>
      )}
    </Badge>
  );
  // Status is only surfaced while highlighting is on; the count also stays
  // visible while editing so progress is clear as people are added.
  const metaFor = (editing: boolean) =>
    highlight ? (
      <>
        {badge}
        {count}
      </>
    ) : editing ? (
      count
    ) : null;

  if (open) {
    return (
      <AsideListField
        label="Volunteers"
        meta={metaFor(true)}
        trailing={
          <Button
            variant="ghost"
            size="icon-sm"
            className="-my-2 -mr-2 text-muted-foreground"
            aria-label="Done editing volunteers"
            title="Done"
            onClick={() => setOpen(false)}
          >
            <Check />
          </Button>
        }
      >
        <VolunteerAssignmentEditor shift={shift} shifts={staffing.shifts} />
      </AsideListField>
    );
  }

  const openEditor = () => setOpen(true);

  return (
    <AsideListField
      label="Volunteers"
      meta={metaFor(false)}
      trailing={
        <Pencil
          aria-hidden
          className="size-4 text-muted-foreground opacity-50 transition-opacity group-hover/volunteers:opacity-100 group-focus-visible/volunteers:opacity-100"
        />
      }
      role="button"
      tabIndex={0}
      aria-label={`Edit volunteers, ${assignedIds.length} of ${shift.preferredCount} assigned`}
      onClick={openEditor}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          openEditor();
        }
      }}
      className="group/volunteers cursor-pointer transition-colors hover:bg-accent/60 focus-visible:ring-[3px] focus-visible:ring-ring/50"
    >
      <UserList
        users={assigned}
        emptyLabel={
          highlight && needed
            ? "Click to assign volunteers"
            : "No volunteers assigned"
        }
      />
    </AsideListField>
  );
}
