"use client";

import { ChevronsUpDown } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";

import { UserAvatar } from "@/components/ui/avatar";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarHeaderToggle,
} from "@/components/ui/sidebar";

import { ActiveContext } from "@/components/utils/active-context";
import { WithPermission } from "@/components/utils/with-permission";
import type { Permissions } from "@/lib/auth/extensions/permissions";
import { useImageUrl } from "@/lib/build-image-url";
import { cn } from "@/lib/utils";
import { useAuth } from "@/providers/client-auth-provider";
import ClassesIcon from "@public/assets/icons/nav/classes.svg";
import CoverageIcon from "@public/assets/icons/nav/coverage.svg";
import DashboardIcon from "@public/assets/icons/nav/dashboard.svg";
import MemberIcon from "@public/assets/icons/nav/member.svg";
import ScheduleIcon from "@public/assets/icons/nav/schedule.svg";
import Logo from "@public/assets/logo.svg";
import { SettingsDialog } from "./settings/settings-dialog";
import { SettingsDropdown } from "./settings/settings-dropdown";

export const navbarItems = [
  {
    href: "/",
    label: "Overview",
    icon: DashboardIcon,
  },
  {
    href: "/schedule",
    label: "Schedule",
    icon: ScheduleIcon,
    permissions: { permission: { shifts: ["view"] } },
  },
  {
    href: "/coverage",
    label: "Coverage Requests",
    icon: CoverageIcon,
    permissions: { permission: { coverage: ["view"] } },
  },
  {
    href: "/classes",
    label: "Classes",
    icon: ClassesIcon,
    permissions: { permission: { classes: ["view"] } },
  },
  {
    href: "/members",
    label: "Member Management",
    icon: MemberIcon,
    permissions: { permission: { users: ["view"] } },
  },
];

function ProfileCard() {
  const { user } = useAuth();
  const userFullname = [user?.name, user?.lastName].filter(Boolean).join(" ");
  const imageUrl = useImageUrl(user?.image);

  return (
    <SettingsDropdown>
      <span
        className={cn(
          "flex w-full min-w-0 items-center gap-3 rounded-xl border bg-card p-2.5 text-left shadow-xs transition-colors",
          "hover:border-primary/40 group-focus-visible/account:outline-2 group-focus-visible/account:outline-primary group-data-[popup-open]/account:border-primary",
          "group-data-[state=collapsed]:rounded-full group-data-[state=collapsed]:border-0 group-data-[state=collapsed]:p-0 group-data-[state=collapsed]:shadow-none",
        )}
      >
        <UserAvatar size="md" src={imageUrl} fallbackText={userFullname} />
        <span className="flex min-w-0 flex-1 flex-col group-data-[state=collapsed]:hidden">
          <span className="truncate text-sm font-medium">{userFullname}</span>
          <span className="truncate text-xs text-muted-foreground">
            {user?.email}
          </span>
        </span>
        <ChevronsUpDown
          aria-hidden="true"
          className="size-4 shrink-0 text-muted-foreground group-data-[state=collapsed]:hidden"
        />
      </span>
    </SettingsDropdown>
  );
}

export function AppNavbar() {
  return (
    <>
      <Sidebar collapsible="icon">
        <SidebarHeader>
          <div className="flex items-center">
            <div className="flex min-w-0 flex-1 items-center gap-3 overflow-hidden transition-opacity duration-200 group-data-[state=collapsed]:opacity-0">
              <Logo className="size-10 shrink-0" />
              <div className="flex shrink-0 flex-col">
                <span className="font-display text-lg leading-6 font-semibold text-primary">
                  Neuron
                </span>
                <span className="text-xs font-medium text-muted-foreground">
                  BC BWP
                </span>
              </div>
            </div>
            <SidebarHeaderToggle />
          </div>
        </SidebarHeader>

        <SidebarContent>
          <SidebarGroup>
            <SidebarGroupContent>
              <nav aria-label="Main">
                <SidebarMenu>
                  {navbarItems.map((item) => (
                    <WithPermission
                      key={item.href}
                      permissions={item.permissions as Permissions}
                    >
                      <ActiveContext url={item.href}>
                        {({ isActive }) => (
                          <SidebarMenuItem>
                            <SidebarMenuButton
                              asChild
                              isActive={isActive}
                              tooltip={item.label}
                            >
                              <Link
                                href={item.href as Route}
                                aria-current={isActive ? "page" : undefined}
                                aria-label={item.label}
                              >
                                <item.icon aria-hidden="true" />
                                <span className="truncate group-data-[state=collapsed]:hidden">
                                  {item.label}
                                </span>
                              </Link>
                            </SidebarMenuButton>
                          </SidebarMenuItem>
                        )}
                      </ActiveContext>
                    </WithPermission>
                  ))}
                </SidebarMenu>
              </nav>
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>

        <SidebarFooter>
          <ProfileCard />
        </SidebarFooter>
      </Sidebar>
      {/* Outside the Sidebar so it stays mounted when the mobile drawer closes. */}
      <SettingsDialog />
    </>
  );
}

AppNavbar.displayName = "AppSidebar";
