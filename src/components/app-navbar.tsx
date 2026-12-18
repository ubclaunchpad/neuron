"use client";

import {
  BookOpen,
  CalendarFold,
  CalendarSync,
  Ellipsis,
  House,
  Settings,
  Users,
} from "lucide-react";
import { useQueryState } from "nuqs";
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
  useSidebar,
} from "@/components/ui/sidebar";

import { ActiveContext } from "@/components/utils/active-context";
import { WithPermission } from "@/components/utils/with-permission";
import type { Permissions } from "@/lib/auth/extensions/permissions";
import { useImageUrl } from "@/lib/build-image-url";
import { cn } from "@/lib/utils";
import { useAuth } from "@/providers/client-auth-provider";
import Logo from "@public/assets/logo.svg";
import { NotificationInbox } from "./notifications/notification-inbox";
import { SettingsDialog, settingsTabParser } from "./settings/settings-dialog";
import { SettingsDropdown } from "./settings/settings-dropdown";

export const navbarItems = [
  {
    href: "/",
    label: "Home",
    icon: House,
  },
  {
    href: "/schedule",
    label: "Schedule",
    icon: CalendarFold,
    permissions: { permission: { shifts: ["view"] } },
  },
  {
    href: "/coverage",
    label: "Coverage Requests",
    icon: CalendarSync,
    permissions: { permission: { coverage: ["view"] } },
  },
  {
    href: "/classes",
    label: "Classes",
    icon: BookOpen,
    permissions: { permission: { classes: ["view"] } },
  },
  {
    href: "/members",
    label: "Member Management",
    icon: Users,
    permissions: { permission: { users: ["view"] } },
  },
];

function AccountMenu() {
  const { user } = useAuth();
  const userFullname = [user?.name, user?.lastName].filter(Boolean).join(" ");
  const imageUrl = useImageUrl(user?.image);

  return (
    <SettingsDropdown>
      <span
        className={cn(
          "flex h-11 w-full min-w-0 items-center gap-1.25 overflow-hidden rounded-lg px-1 text-left transition-[height,background-color] duration-200 ease-linear hover:bg-sidebar-accent group-data-[popup-open]/account:bg-sidebar-accent",
          "group-focus-visible/account:outline-2 group-focus-visible/account:outline-primary",
          "group-data-[state=collapsed]:h-8",
        )}
      >
        <UserAvatar size="sm" src={imageUrl} fallbackText={userFullname} />
        <span className="min-w-0 flex-1 transition-opacity duration-200 group-data-[state=collapsed]:pointer-events-none group-data-[state=collapsed]:opacity-0">
          <span className="block truncate text-sm font-medium">
            {userFullname}
          </span>
          <span className="block truncate text-xs text-muted-foreground">
            {user?.email}
          </span>
        </span>
        <Ellipsis
          aria-hidden="true"
          className="size-4 shrink-0 text-muted-foreground transition-opacity duration-200 group-data-[state=collapsed]:pointer-events-none group-data-[state=collapsed]:opacity-0"
        />
      </span>
    </SettingsDropdown>
  );
}

export function AppNavbar() {
  const { setOpenMobile } = useSidebar();
  const [, setSettings] = useQueryState("settings", settingsTabParser);
  return (
    <>
      <Sidebar collapsible="icon">
        <SidebarHeader>
          <div className="flex items-center">
            <div className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden transition-opacity duration-200 group-data-[state=collapsed]:pointer-events-none group-data-[state=collapsed]:opacity-0">
              <Logo className="size-8 shrink-0" />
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
              <div className="mb-2 flex flex-col gap-1 border-b pb-2">
                <AccountMenu />
                <NotificationInbox />
              </div>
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
                                <span className="truncate transition-opacity duration-200 group-data-[state=collapsed]:pointer-events-none group-data-[state=collapsed]:opacity-0">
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
          <SidebarMenuButton
            tooltip="Settings"
            aria-label="Settings"
            onClick={() => {
              setOpenMobile(false);
              void setSettings("profile");
            }}
          >
            <Settings />
            <span className="truncate transition-opacity duration-200 group-data-[state=collapsed]:pointer-events-none group-data-[state=collapsed]:opacity-0">
              Settings
            </span>
          </SidebarMenuButton>
        </SidebarFooter>
      </Sidebar>
      {/* Outside the Sidebar so it stays mounted when the mobile drawer closes. */}
      <SettingsDialog />
    </>
  );
}

AppNavbar.displayName = "AppSidebar";
