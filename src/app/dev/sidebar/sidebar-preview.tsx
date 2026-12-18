"use client";

import { Fragment, useState } from "react";
import {
  CircleUserRound,
  Inbox,
  ChevronsUpDown,
  Ellipsis,
  Settings,
} from "lucide-react";
import Logo from "@public/assets/logo.svg";
import { NotificationInbox } from "@/components/notifications/notification-inbox";
import { navbarItems } from "@/components/app-navbar";
import { SettingsDropdown } from "@/components/settings/settings-dropdown";
import {
  SettingsDialog,
  settingsTabParser,
} from "@/components/settings/settings-dialog";
import {
  Sidebar,
  SidebarHeader,
  SidebarHeaderToggle,
  SidebarContent,
  SidebarGroup,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
  SidebarFooter,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { UserAvatar } from "@/components/ui/avatar";
import { useAuth } from "@/providers/client-auth-provider";
import { useImageUrl } from "@/lib/build-image-url";
import { cn } from "@/lib/utils";
import { parseAsStringLiteral, useQueryState } from "nuqs";

const layouts = [
  ["C", "Split controls", "Aligned account and Settings rows."],
  ["F", "Below the brand", "A full account row above navigation."],
  ["G", "Role and name", "Role under the name with Settings above."],
  ["H", "Email and name", "Email under the name with Settings above."],
  ["I", "Aligned profile", "Small avatar, name and email under the brand."],
  ["J", "First navigation row", "Profile icon and email, with no divider."],
  ["K", "Wide email", "Email spans the row beneath the avatar and name."],
  ["L", "Aligned footer", "Compact name and email above Settings."],
] as const;

type Layout = (typeof layouts)[number][0];
const layoutParser = parseAsStringLiteral(
  layouts.map(([key]) => key),
).withDefault("F");

const placements = [
  ["brand", "Beside the logo", "In the header, next to the collapse button."],
  ["profile", "Beside the profile", "Moves with the account menu."],
  [
    "below",
    "Below the profile",
    "A notification row beneath the account menu.",
  ],
  ["navigation", "In navigation", "A full row below Home."],
  ["footer", "Above Settings", "A full row pinned near Settings."],
] as const;
const placementParser = parseAsStringLiteral(
  placements.map(([key]) => key),
).withDefault("profile");

function SidebarInbox({ row = false }: { row?: boolean }) {
  const { isMobile, open } = useSidebar();
  const showCount = row && (isMobile || open);
  return (
    <NotificationInbox
      side={isMobile ? "bottom" : "right"}
      renderTrigger={(count) => {
        const label = count
          ? `Notifications, ${count} unread`
          : "Notifications";
        const icon = (
          <span className="relative flex shrink-0">
            <Inbox className="size-4.5" />
            {count > 0 && !showCount && (
              <span className="absolute -top-0.5 -right-0.5 size-2 rounded-full bg-destructive" />
            )}
          </span>
        );
        return row ? (
          <SidebarMenuButton aria-label={label} tooltip="Notifications">
            {icon}
            <span className="group-data-[state=collapsed]:hidden">
              Notifications
            </span>
            {count > 0 && showCount && (
              <Badge variant="notification-sm" className="ml-auto shrink-0">
                {count > 99 ? "99+" : count}
              </Badge>
            )}
          </SidebarMenuButton>
        ) : (
          <Button aria-label={label} variant="sidebar" size="icon-sm">
            {icon}
          </Button>
        );
      }}
    />
  );
}

function Profile({ option }: { option: Layout }) {
  const { user } = useAuth();
  const { isMobile, open } = useSidebar();
  const compact = !isMobile && !open;
  const image = useImageUrl(user?.image);
  const name = [user?.name, user?.lastName].filter(Boolean).join(" ");
  const aligned =
    option === "C" || option === "I" || option === "K" || option === "L";
  const Arrow = aligned ? Ellipsis : ChevronsUpDown;
  const showEmail =
    option === "H" || option === "I" || option === "J" || option === "L";
  return (
    <SettingsDropdown>
      <span
        className={cn(
          "flex items-center gap-2 rounded-lg text-left hover:bg-sidebar-accent group-focus-visible/account:outline-2 group-focus-visible/account:outline-primary group-data-[popup-open]/account:bg-sidebar-accent",
          compact ? "p-1" : "p-2",
          aligned && !compact && "gap-1.25 px-1.25 py-1",
          option === "K" && !compact && "flex-wrap gap-y-0.5",
          option === "J" && "justify-center py-1",
          option === "J" && compact && "mx-auto size-8",
        )}
      >
        {option === "J" ? (
          <CircleUserRound className="size-4.5 shrink-0 text-sidebar-foreground/85" />
        ) : (
          <UserAvatar
            src={image}
            fallbackText={name}
            size={aligned && !compact ? "sm" : "default"}
          />
        )}
        {!compact && (
          <>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{name}</span>
              {option === "G" && (
                <span className="block truncate text-xs capitalize text-muted-foreground">
                  {user?.role}
                </span>
              )}
              {showEmail && (
                <span className="block truncate text-xs text-muted-foreground">
                  {user?.email}
                </span>
              )}
            </span>
            {option !== "J" && (
              <Arrow className="size-4 shrink-0 text-muted-foreground" />
            )}
            {option === "K" && (
              <span className="basis-full truncate px-0.75 text-xs text-muted-foreground">
                {user?.email}
              </span>
            )}
          </>
        )}
      </span>
    </SettingsDropdown>
  );
}

function Choices<T extends string>({
  title,
  items,
  value,
  onChange,
}: {
  title: string;
  items: readonly (readonly [T, string, string])[];
  value: T;
  onChange: (key: T) => void;
}) {
  return (
    <fieldset className="mt-6">
      <legend className="mb-2 text-sm font-semibold">{title}</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        {items.map(([key, label, description]) => (
          <div key={key} className="grid content-start gap-1.5">
            <Button
              variant={value === key ? "default" : "outline"}
              aria-pressed={value === key}
              onClick={() => onChange(key)}
            >
              {key.length === 1 ? `${key} · ${label}` : label}
            </Button>
            <span className="text-xs text-muted-foreground">{description}</span>
          </div>
        ))}
      </div>
    </fieldset>
  );
}

function Preview() {
  const [profile, setProfile] = useQueryState("layout", layoutParser);
  const [selected, setSelected] = useState(0);
  const [, setSettings] = useQueryState("settings", settingsTabParser);
  const { open, isMobile, setOpenMobile } = useSidebar();
  const [placement, setPlacement] = useQueryState("inbox", placementParser);
  const compact = !isMobile && !open;
  function openSettings() {
    setOpenMobile(false);
    void setSettings("profile");
  }
  const settingsRow = (
    <SidebarMenuButton
      tooltip="Settings"
      aria-label="Settings"
      onClick={openSettings}
    >
      <Settings />
      <span className="group-data-[state=collapsed]:hidden">Settings</span>
    </SidebarMenuButton>
  );
  const account = (
    <div
      className={cn(
        "flex items-center gap-1",
        (compact || placement === "below") && "flex-col",
      )}
    >
      <div className="flex min-w-0 w-full flex-col">
        <Profile option={profile} />
      </div>
      {(placement === "profile" || placement === "below") && (
        <SidebarInbox row={placement === "below" && !compact} />
      )}
    </div>
  );
  const actions = (
    <>
      {placement === "footer" && <SidebarInbox row />}
      {settingsRow}
    </>
  );
  return (
    <>
      <Sidebar collapsible="icon">
        <SidebarHeader>
          <div className="flex items-center">
            <div className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden group-data-[state=collapsed]:invisible">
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
            {placement === "brand" && !compact && <SidebarInbox />}
            <SidebarHeaderToggle />
          </div>
          {placement === "brand" && compact && <SidebarInbox />}
        </SidebarHeader>
        <SidebarContent>
          <SidebarGroup>
            {(profile === "F" ||
              profile === "I" ||
              profile === "J" ||
              profile === "K") && (
              <div
                className={profile === "J" ? "mb-0.5" : "mb-2 border-b pb-2"}
              >
                {account}
              </div>
            )}
            <nav aria-label="Preview navigation">
              <SidebarMenu>
                {navbarItems.map(({ label, icon: Icon }, index) => (
                  <Fragment key={label}>
                    <SidebarMenuItem>
                      <SidebarMenuButton
                        tooltip={label}
                        aria-label={label}
                        isActive={selected === index}
                        aria-pressed={selected === index}
                        onClick={() => {
                          setSelected(index);
                          setOpenMobile(false);
                        }}
                      >
                        <Icon />
                        <span className="group-data-[state=collapsed]:hidden">
                          {label}
                        </span>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                    {index === 0 && placement === "navigation" && (
                      <SidebarMenuItem>
                        <SidebarInbox row />
                      </SidebarMenuItem>
                    )}
                  </Fragment>
                ))}
              </SidebarMenu>
            </nav>
          </SidebarGroup>
        </SidebarContent>
        <SidebarFooter>
          {(profile === "C" || profile === "L") && account}
          {actions}
          {(profile === "G" || profile === "H") && account}
        </SidebarFooter>
      </Sidebar>
      <main className="min-w-0 flex-1 bg-background">
        <header className="flex h-16 items-center gap-3 border-b px-5">
          <SidebarTrigger className="md:hidden" />
          <h1 className="font-display text-lg font-semibold">
            {navbarItems[selected]?.label}
          </h1>
        </header>
        <div className="mx-auto max-w-2xl px-5 py-6">
          <p className="text-xs font-semibold uppercase tracking-widest text-primary">
            Neuron · Development
          </p>
          <h2 className="mt-2 font-display text-2xl font-semibold">
            Sidebar preview
          </h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            Mix a profile layout with an inbox position. Both choices stay in
            the URL.
          </p>
          <Choices
            title="Profile layout"
            items={layouts}
            value={profile}
            onChange={(key) => {
              void setProfile(key);
              if (isMobile) setOpenMobile(true);
            }}
          />
          <Choices
            title="Notifications"
            items={placements}
            value={placement}
            onChange={(key) => {
              void setPlacement(key);
              if (isMobile) setOpenMobile(true);
            }}
          />
          <p className="mt-4 text-sm leading-6 text-muted-foreground">
            Navigation stays in this preview. The inbox and account menus use
            your signed-in account.
          </p>
        </div>
      </main>
      <SettingsDialog />
    </>
  );
}

export function SidebarPreview() {
  return (
    <SidebarProvider>
      <Preview />
    </SidebarProvider>
  );
}
