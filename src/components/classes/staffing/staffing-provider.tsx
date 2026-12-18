"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { toast } from "sonner";
import { clientApi } from "@/trpc/client";
import type { SetAssignedInput } from "@/models/api/assignment";
import type { AssignmentCandidate } from "@/models/assignment";
import { USE_FAKE_VOLUNTEERS } from "./assignment-config";
import { createAssignmentPreview } from "./assignment-preview-data";
import {
  initialAssignments,
  type Assignments,
  type AssignmentShift,
  type AssignmentVolunteer,
} from "./prototype-data";

export type StaffingContextValue = {
  shifts: AssignmentShift[];
  volunteers: AssignmentVolunteer[];
  assignments: Assignments;
  assignedInfo: Record<string, AssignmentCandidate[]>;
  isSaving: boolean;
  isLoading: boolean;
  assign: (
    shift: AssignmentShift,
    volunteerId: string,
    assigned: boolean,
    overrides: SetAssignedInput["overrides"],
  ) => Promise<void>;
};

const NO_VOLUNTEERS: AssignmentVolunteer[] = [];
const NO_INFO: Record<string, AssignmentCandidate[]> = {};

const StaffingContext = createContext<StaffingContextValue | null>(null);

/** Null when the user cannot manage volunteers; staffing UI hides itself. */
export function useStaffing() {
  return useContext(StaffingContext);
}

type StaffingProviderProps = {
  enabled: boolean;
  termId: string;
  shifts: AssignmentShift[];
  children: ReactNode;
};

export function StaffingProvider({
  enabled,
  children,
  ...props
}: StaffingProviderProps) {
  if (!enabled)
    return <StaffingContext value={null}>{children}</StaffingContext>;
  return (
    <EnabledStaffingProvider {...props}>{children}</EnabledStaffingProvider>
  );
}

function EnabledStaffingProvider({
  termId,
  shifts,
  children,
}: Omit<StaffingProviderProps, "enabled">) {
  const utils = clientApi.useUtils();
  const mutation = clientApi.assignment.setAssigned.useMutation({
    meta: { suppressToast: true },
  });
  const live = clientApi.assignment.schedules.useQuery(
    { termId },
    { enabled: !USE_FAKE_VOLUNTEERS },
  );
  const [isSaving, setIsSaving] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const [fakeEdits, setFakeEdits] = useState<Assignments>({});
  const preview = useMemo(
    () => (USE_FAKE_VOLUNTEERS ? createAssignmentPreview(shifts) : null),
    [shifts],
  );

  const volunteers =
    preview?.volunteers ?? live.data?.volunteers ?? NO_VOLUNTEERS;
  const assignments = useMemo(
    () =>
      preview
        ? { ...initialAssignments(preview.schedules), ...fakeEdits }
        : initialAssignments(live.data?.schedules ?? []),
    [preview, fakeEdits, live.data?.schedules],
  );
  const assignedInfo = live.data?.assignedInfo ?? NO_INFO;

  const refresh = useCallback(
    () =>
      Promise.all([
        utils.assignment.schedules.invalidate({ termId }),
        utils.assignment.candidates.invalidate(),
        utils.class.invalidate(),
        utils.shift.invalidate(),
        utils.volunteer.invalidate(),
      ]),
    [utils, termId],
  );

  const assign = useCallback<StaffingContextValue["assign"]>(
    async (shift, volunteerId, assigned, overrides) => {
      if (USE_FAKE_VOLUNTEERS) {
        const name = volunteers.find((v) => v.id === volunteerId)?.name;
        const change = (add: boolean) => (current: Assignments) => {
          const ids =
            current[shift.scheduleId] ?? assignments[shift.scheduleId] ?? [];
          return {
            ...current,
            [shift.scheduleId]: add
              ? [...new Set([...ids, volunteerId])]
              : ids.filter((id) => id !== volunteerId),
          };
        };
        setFakeEdits(change(assigned));
        setAnnouncement(
          `${name ?? "Volunteer"} ${assigned ? "added to" : "removed from"} ${shift.name}.`,
        );
        toast.success(
          `${name ?? "Volunteer"} ${assigned ? "added" : "removed"}`,
          {
            description: `${shift.name} · ${shift.recurrenceLabel ?? "Every week"}`,
            duration: 8000,
            action: {
              label: "Undo",
              onClick: () => {
                setFakeEdits(change(!assigned));
                setAnnouncement(`Undid change for ${name ?? "volunteer"}.`);
              },
            },
          },
        );
        return;
      }

      const input = {
        scheduleId: shift.scheduleId,
        volunteerId,
        assigned,
        overrides,
      };
      setIsSaving(true);
      try {
        const result = await mutation.mutateAsync(input);
        await refresh();
        if (result.changed)
          toast.success(assigned ? "Volunteer assigned" : "Volunteer removed", {
            description: shift.name,
            duration: 8000,
            action: {
              label: "Undo",
              onClick: () => {
                void (async () => {
                  setIsSaving(true);
                  try {
                    await mutation.mutateAsync({
                      ...input,
                      assigned: !assigned,
                      overrides: { availability: true, overstaffing: true },
                      expectedRevision: result.revision,
                    });
                    await refresh();
                    toast.success("Assignment change undone");
                  } catch (error) {
                    toast.error(
                      error instanceof Error
                        ? error.message
                        : "Could not undo this change.",
                    );
                    await refresh();
                  } finally {
                    setIsSaving(false);
                  }
                })();
              },
            },
          });
        setAnnouncement(
          assigned ? "Volunteer assigned." : "Volunteer removed.",
        );
      } catch (error) {
        toast.error(
          error instanceof Error
            ? error.message
            : "Could not update this assignment.",
        );
        await refresh();
      } finally {
        setIsSaving(false);
      }
    },
    [assignments, mutation, refresh, volunteers],
  );

  const value = useMemo(
    () => ({
      shifts,
      volunteers,
      assignments,
      assignedInfo,
      isSaving,
      isLoading: !USE_FAKE_VOLUNTEERS && live.isPending,
      assign,
    }),
    [
      shifts,
      volunteers,
      assignments,
      assignedInfo,
      isSaving,
      live.isPending,
      assign,
    ],
  );

  return (
    <StaffingContext value={value}>
      {children}
      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>
    </StaffingContext>
  );
}
