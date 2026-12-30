import { UserAvatar } from "@/components/ui/avatar";

import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useImageUrl } from "@/lib/build-image-url";
import { Role, UserStatus } from "@/models/interfaces";
import { NEURON_TIMEZONE } from "@/lib/constants";
import { timeZoneLabel } from "@/lib/time-zone";
import { Temporal } from "@/lib/temporal";
import type { Term } from "@/models/term";
import type { ListUser } from "@/models/user";
import { useAuth } from "@/providers/client-auth-provider";
import NiceModal from "@ebay/nice-modal-react";
import {
  Ban,
  ChevronDown,
  DownloadIcon,
  MoreHorizontalIcon,
  Power,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ListItem } from "../list";
import { useSetListedUserStatus } from "../use-set-listed-user-status";
import { StatusBadge } from "../status-badge";
import { UserProfileDialog } from "../user-profile-dialog";
import {
  ShellHeader,
  ShellSearchInput,
  useUsersViewShellContext,
  UsersList,
  UsersViewShell,
} from "./users-view-shell";
import { formatAvailabilityByDay } from "@/utils/availabilityUtils";
import { useRefreshShiftDetails } from "@/components/schedule/use-refresh-shift-details";
import { clientApi } from "@/trpc/client";
import type { RouterOutputs } from "@/trpc/types";

export function ViewVolunteersView({ className }: { className?: string }) {
  return (
    <UsersViewShell
      className={className}
      rolesToInclude={[Role.volunteer]}
      statusesToInclude={[UserStatus.active, UserStatus.inactive]}
    >
      <ShellHeader>
        <ShellSearchInput />
        <ExportAvailabilityButton />
      </ShellHeader>

      <UsersList>
        {(user) => <ViewVolunteerListItem key={user.id} user={user} />}
      </UsersList>
    </UsersViewShell>
  );
}

function ExportAvailabilityButton() {
  const { query } = useUsersViewShellContext();
  const [isExporting, setIsExporting] = useState(false);
  const utils = clientApi.useUtils();
  const { data: allTerms } = clientApi.term.all.useQuery();
  // Volunteers can't answer for a draft term, so there's nothing to export.
  const terms = allTerms?.filter(({ published }) => published);

  const handleExport = async (term: Term) => {
    if (isExporting) return;
    try {
      setIsExporting(true);
      const volunteers = await utils.availability.export.fetch(
        { termId: term.id, search: query },
        // handleExport reports failures itself; skip the global error toast.
        { meta: { suppressToast: true }, staleTime: 0 },
      );

      if (volunteers.length === 0) {
        toast.info(
          query.trim()
            ? "No volunteers match your search."
            : "No volunteers to export yet.",
        );
        return;
      }

      const csv = buildVolunteerAvailabilityCsv(volunteers);
      // "Fall (2026)" -> "fall-2026", never "fall-2026-" or empty.
      const termSlug =
        term.name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-+|-+$/g, "") || "term";
      const date = Temporal.Now.plainDateISO(NEURON_TIMEZONE).toString();
      triggerCsvDownload(
        csv,
        `volunteers-availability-${termSlug}-${date}.csv`,
      );
      toast.success("Availability exported.");
    } catch (error) {
      console.error(error);
      toast.error("Couldn't export availability. Try again.");
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={!terms?.length}
        // Focusable while exporting, so keyboard focus stays on it; a pick
        // made meanwhile is ignored.
        render={
          <Button
            variant="outline"
            pending={isExporting}
            focusableWhenDisabled
          />
        }
      >
        <DownloadIcon />
        Export as CSV
        <ChevronDown />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Availability for</DropdownMenuLabel>
          {terms?.map((term) => (
            <DropdownMenuItem
              key={term.id}
              onSelect={() => void handleExport(term)}
            >
              <span className="truncate">{term.name}</span>
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

type ExportVolunteer = RouterOutputs["availability"]["export"][number];

const CSV_HEADERS = [
  "First Name",
  "Last Name",
  "Preferred Name",
  "Email",
  "Phone",
  "City",
  "Province",
  "Status",
  "Hours per Week",
  `Availability (${timeZoneLabel(NEURON_TIMEZONE)})`,
] as const;

function buildVolunteerAvailabilityCsv(volunteers: ExportVolunteer[]): string {
  const rows = volunteers.map((volunteer) => [
    volunteer.name ?? "",
    volunteer.lastName ?? "",
    volunteer.preferredName ?? "",
    volunteer.email ?? "",
    volunteer.phoneNumber ?? "",
    volunteer.city ?? "",
    volunteer.province ?? "",
    volunteer.status ?? "",
    volunteer.availability?.hoursPerWeek ?? "",
    formatAvailabilityByDay(volunteer.availability?.slots),
  ]);

  return [CSV_HEADERS, ...rows]
    .map((row) => row.map(escapeCsv).join(","))
    .join("\n");
}

function escapeCsv(
  value: string | number | boolean | null | undefined,
): string {
  if (value === null || value === undefined) return "";
  let str = String(value);
  // Prevent CSV formula injection in spreadsheet applications
  if (/^[=+\-@]/.test(str)) {
    str = `\t${str}`;
  }
  if (/[",\n\t]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function triggerCsvDownload(csv: string, filename: string) {
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.setAttribute("download", filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

// Renders from the list data. A query per row would refetch every member
// whenever the window regains focus.
export function ViewVolunteerListItem({ user }: { user: ListUser }) {
  const { user: ownUser } = useAuth();
  const apiUtils = clientApi.useUtils();
  const avatarSrc = useImageUrl(user.image);
  const refreshShifts = useRefreshShiftDetails();

  const setListedUserStatus = useSetListedUserStatus();

  const { mutate: activateMutation } = clientApi.user.activate.useMutation({
    onSuccess: async ({ userId }) => {
      await Promise.all([
        setListedUserStatus(userId, UserStatus.active),
        apiUtils.user.byId.invalidate({ userId }),
        refreshShifts(),
      ]);
    },
  });
  const { mutate: deactivateMutation } = clientApi.user.deactivate.useMutation({
    onSuccess: async ({ userId }) => {
      await Promise.all([
        setListedUserStatus(userId, UserStatus.inactive),
        apiUtils.user.byId.invalidate({ userId }),
        refreshShifts(),
      ]);
    },
  });

  return (
    <ListItem
      leadingContent={
        <UserAvatar src={avatarSrc} fallbackText={user.name} size="lg" />
      }
      mainContent={
        <>
          <div className="flex gap-2 items-center">
            <span className="truncate">
              {user.name} {user.lastName}
            </span>
          </div>
          <span className="block text-sm text-muted-foreground truncate">
            {user.email}
          </span>
        </>
      }
      endContent={
        <>
          <StatusBadge status={user.status} className="self-center" />

          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <Button
                variant="outline"
                aria-label={`Actions for ${user.name} ${user.lastName}`}
                size="icon-sm"
              >
                <MoreHorizontalIcon />
              </Button>
            </DropdownMenuTrigger>

            <DropdownMenuContent className="w-60" align="end">
              <DropdownMenuGroup>
                <DropdownMenuLabel>User Actions</DropdownMenuLabel>
                <DropdownMenuItem
                  onSelect={() => {
                    void NiceModal.show(UserProfileDialog, {
                      userId: user.id,
                      initialUser: user,
                    });
                  }}
                >
                  View Profile...
                </DropdownMenuItem>
                <DropdownMenuItem>Reset Password</DropdownMenuItem>
                {ownUser?.id !== user.id && (
                  <>
                    <DropdownMenuSeparator />
                    {user.status === "active" ? (
                      <ConfirmDialog
                        title={`Disable access for ${user.name} ${user.lastName}?`}
                        description={`${user.name} ${user.lastName} will no longer be able to access Neuron and will receive a notification email. You can re-enable access later.`}
                        confirmLabel="Disable access"
                        cancelLabel="Keep access"
                        confirmVariant="destructive"
                      >
                        <DropdownMenuItem
                          variant="destructive"
                          onSelect={() =>
                            deactivateMutation({ userId: user.id })
                          }
                        >
                          <Ban />
                          <span>Disable Neuron Access</span>
                        </DropdownMenuItem>
                      </ConfirmDialog>
                    ) : (
                      <DropdownMenuItem
                        onSelect={() => activateMutation({ userId: user.id })}
                      >
                        <Power />
                        <span>Re-enable Neuron Access</span>
                      </DropdownMenuItem>
                    )}
                  </>
                )}
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </>
      }
    />
  );
}
