"use client";

import { Flag, LogOut, Settings, UserCircle2 } from "lucide-react";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { forceLogout } from "@/lib/auth/logout";
import { useAuth } from "@/providers/client-auth-provider";
import NiceModal from "@ebay/nice-modal-react";
import { useQueryState } from "nuqs";
import { ReportIssueDialog } from "../report-issue-dialog";
import { useSidebar } from "@/components/ui/sidebar";
import { settingsTabParser } from "./settings-dialog";

export function SettingsDropdown({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const { setOpenMobile } = useSidebar();
  const [, setSettingsTab] = useQueryState("settings", settingsTabParser);
  const handleLogout = async () => {
    await forceLogout();
  };

  return (
    <>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger
          aria-label={`Account and settings for ${user?.email ?? "your profile"}`}
          className="group/account min-w-0"
        >
          {children}
        </DropdownMenuTrigger>
        <DropdownMenuContent
          className="w-80 max-w-(--available-width)"
          align="start"
          side="top"
        >
          <DropdownMenuGroup>
            <DropdownMenuItem disabled>
              <UserCircle2 />
              <span className="truncate">{user?.email}</span>
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={() => {
                // The dialog lives outside the drawer so it survives this close.
                setOpenMobile(false);
                void setSettingsTab("profile");
              }}
            >
              <Settings />
              Settings
            </DropdownMenuItem>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuItem
              onSelect={() => NiceModal.show(ReportIssueDialog)}
            >
              <Flag />
              <span>Report Issue</span>
            </DropdownMenuItem>
            <DropdownMenuItem variant="destructive" onSelect={handleLogout}>
              <LogOut />
              <span>Logout</span>
            </DropdownMenuItem>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}
