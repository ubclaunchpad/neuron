"use client";

import { ChevronRight, PanelLeftClose, PanelLeftOpen, X } from "lucide-react";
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
  useSidebar,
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
import LogIcon from "@public/assets/icons/nav/log.svg";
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
  // {
  //   href: "/logs",
  //   label: "Log History",
  //   icon: LogIcon,
  //   permissions: { permission: { logs: ["view"] } },
  // },
];

function ProfileCard() {
  const { user } = useAuth();
  const userFullname = `${user?.name} ${user?.lastName}`;
  const imageUrl = useImageUrl(user?.image);

  return (
    <SettingsDropdown
      className={cn(
        "flex w-full min-w-0 flex-1 items-center justify-between",
        "bg-card shadow rounded-lg",
        "p-3 transition-[padding,margin]",
        "focus-visible:ring-2 focus-visible:ring-ring/50",
        "group-data-[state=collapsed]:p-0.5! group-data-[state=collapsed]:my-2.5 group-data-[state=collapsed]:rounded-lg",
        "group-data-[state=collapsed]:shrink-0 group-data-[state=collapsed]:gap-0 group-data-[state=collapsed]:min-w-max",
      )}
    >
      <div
        className={cn(
          "flex h-10 min-w-0 items-center gap-2",
          "group-data-[state=collapsed]:gap-0",
        )}
      >
        <UserAvatar size="md" src={imageUrl} fallbackText={userFullname} />

        <div
          className={cn(
            "flex min-w-0 flex-col items-start justify-center transition-opacity duration-200",
            "group-data-[state=collapsed]:w-0 group-data-[state=collapsed]:h-0 group-data-[state=collapsed]:overflow-hidden group-data-[state=collapsed]:opacity-0",
          )}
        >
          <span className="truncate text-sm font-medium text-foreground max-w-full">
            {user?.name}
          </span>
          <span className="truncate text-xs text-muted-foreground max-w-full">
            {user?.email}
          </span>
        </div>
      </div>

      <ChevronRight
        aria-hidden="true"
        className={cn(
          "size-4 transition-opacity duration-200 text-muted-foreground",
          "group-data-[state=collapsed]:size-0 group-data-[state=collapsed]:opacity-0",
        )}
      />
    </SettingsDropdown>
  );
}

export function AppNavbar() {
  const { isMobile, open, toggleSidebar } = useSidebar();

  return (
    <>
      <Sidebar collapsible="icon">
        <SidebarHeader className="p-5">
          <SidebarMenu>
            <SidebarMenuItem className="relative h-10">
              <div
                className={cn(
                  "absolute inset-0 flex items-center justify-between w-full overflow-hidden",
                  "transition-opacity duration-200 ease-in-out",
                  "opacity-100 group-data-[state=collapsed]:opacity-0",
                  "pointer-events-auto group-data-[state=collapsed]:pointer-events-none",
                )}
                inert={!isMobile && !open}
              >
                <div className="inline-flex items-center gap-3">
                  <Logo className="h-10 w-10 shrink-0" />
                  <span className="font-light text-primary text-[1.5rem] shrink-0">
                    BC BWP
                  </span>
                </div>

                <div className="ml-auto flex items-center gap-1">
                  <SidebarMenuButton
                    onClick={toggleSidebar}
                    aria-label="Toggle sidebar"
                    className="h-10 [&_svg]:size-6.25 group-data-[collapsible=icon]:p-[7.5px]!"
                  >
                    {isMobile ? (
                      <X className="text-muted-foreground" />
                    ) : (
                      <PanelLeftClose className="text-muted-foreground" />
                    )}
                  </SidebarMenuButton>
                </div>
              </div>

              <div
                className={cn(
                  "absolute inset-0 flex items-center justify-end gap-1 w-full overflow-hidden",
                  "transition-opacity duration-200 ease-in-out",
                  "opacity-0 group-data-[state=collapsed]:opacity-100",
                  "group-data-[state=collapsed]:pointer-events-auto pointer-events-none",
                )}
                inert={isMobile || open}
              >
                <SidebarMenuButton
                  onClick={toggleSidebar}
                  aria-label="Toggle sidebar"
                  className="h-10 [&_svg]:size-6.25 group-data-[collapsible=icon]:p-[7.5px]!"
                >
                  <PanelLeftOpen className="text-muted-foreground" />
                </SidebarMenuButton>
              </div>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarHeader>

        <SidebarContent>
          <SidebarGroup className="p-5">
            <SidebarGroupContent>
              <SidebarMenu className="gap-0">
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
                            className={cn(
                              "relative h-11.4 group-data-[state=collapsed]:h-10 my-1.5 group-data-[state=collapsed]:my-[0.425rem]",
                              "overflow-visible transition-all",
                              "before:absolute before:-left-6.25 before:top-0 before:bottom-0  before:w-1.25 before:rounded-r-md before:bg-primary-muted before:transition-[left] data-[active=true]:before:-left-5",
                            )}
                          >
                            <Link href={item.href as Route}>
                              <item.icon aria-hidden="true" />
                              <span className="text-sm font-medium truncate">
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
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>

        <SidebarFooter className="p-5">
          <ProfileCard />
        </SidebarFooter>
      </Sidebar>
      {/* Outside the Sidebar so it stays mounted when the mobile drawer closes. */}
      <SettingsDialog />
    </>
  );
}

AppNavbar.displayName = "AppSidebar";
