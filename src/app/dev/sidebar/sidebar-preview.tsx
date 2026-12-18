"use client";

import { useState } from "react";
import { ChevronRight, ChevronsUpDown, Ellipsis, Settings } from "lucide-react";
import Logo from "@public/assets/logo.svg";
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
import { Button } from "@/components/ui/button";
import { UserAvatar } from "@/components/ui/avatar";
import { useAuth } from "@/providers/client-auth-provider";
import { useImageUrl } from "@/lib/build-image-url";
import { cn } from "@/lib/utils";
import { parseAsStringLiteral, useQueryState } from "nuqs";

const layouts = [
  ["A", "Compact", "Name and account menu in one row."],
  ["B", "Profile card", "Email and avatar on a raised card."],
  ["C", "Split controls", "Aligned account and Settings rows."],
  ["D", "Header avatar", "Avatar beside the Neuron wordmark."],
  ["E", "Inline settings", "A gear beside the account menu."],
  ["F", "Below the brand", "A full account row above navigation."],
  ["G", "Role and name", "Role under the name with Settings above."],
  ["H", "Email and name", "Email under the name with Settings above."],
] as const;

type Layout = (typeof layouts)[number][0];
const layoutParser = parseAsStringLiteral(
  layouts.map(([key]) => key),
).withDefault("A");

function Profile({ option }: { option: Layout }) {
  const { user } = useAuth();
  const { isMobile, open } = useSidebar();
  const compact = !isMobile && !open;
  const image = useImageUrl(user?.image);
  const name = [user?.name, user?.lastName].filter(Boolean).join(" ");
  const card = option === "B";
  const header = option === "D";
  const Arrow = card
    ? ChevronRight
    : option === "C"
      ? Ellipsis
      : ChevronsUpDown;
  return (
    <SettingsDropdown>
      <span
        className={cn(
          "flex items-center gap-2 rounded-lg text-left hover:bg-sidebar-accent group-focus-visible/account:outline-2 group-focus-visible/account:outline-primary group-data-[popup-open]/account:bg-sidebar-accent",
          header ? "p-0" : compact ? "p-1" : "p-2",
          option === "C" && !compact && "gap-1.25 px-1.25 py-1",
          card && !compact && "bg-card shadow-sm",
        )}
      >
        <UserAvatar
          src={image}
          fallbackText={name}
          size={
            (option === "C" || header) && !compact
              ? "sm"
              : card && !compact
                ? "md"
                : "default"
          }
        />
        {!header && !compact && (
          <>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{name}</span>
              {option === "G" && (
                <span className="block truncate text-xs capitalize text-muted-foreground">
                  {user?.role}
                </span>
              )}
              {(card || option === "H") && (
                <span className="block truncate text-xs text-muted-foreground">
                  {user?.email}
                </span>
              )}
            </span>
            {option !== "E" && (
              <Arrow className="size-4 shrink-0 text-muted-foreground" />
            )}
          </>
        )}
      </span>
    </SettingsDropdown>
  );
}

function Preview() {
  const [profile, setProfile] = useQueryState("layout", layoutParser);
  const [selected, setSelected] = useState(0);
  const [, setSettings] = useQueryState("settings", settingsTabParser);
  const { open, isMobile, setOpenMobile } = useSidebar();
  const header = profile === "D";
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
            {header && !compact && (
              <div className="mr-1 flex">
                <Profile option={profile} />
              </div>
            )}
            <SidebarHeaderToggle />
          </div>
          {header && compact && <Profile option={profile} />}
        </SidebarHeader>
        <SidebarContent>
          <SidebarGroup>
            {profile === "F" && (
              <div className="mb-2 flex flex-col border-b pb-2">
                <Profile option={profile} />
              </div>
            )}
            <nav aria-label="Preview navigation">
              <SidebarMenu>
                {navbarItems.map(({ label, icon: Icon }, index) => (
                  <SidebarMenuItem key={label}>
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
                ))}
              </SidebarMenu>
            </nav>
          </SidebarGroup>
        </SidebarContent>
        <SidebarFooter>
          {(profile === "G" || profile === "H") && settingsRow}
          {profile === "E" ? (
            <div
              className={cn("flex items-center gap-1", compact && "flex-col")}
            >
              <div className="flex min-w-0 flex-1 flex-col">
                <Profile option={profile} />
              </div>
              <Button
                size="icon-sm"
                variant="sidebar"
                aria-label="Settings"
                onClick={openSettings}
              >
                <Settings />
              </Button>
            </div>
          ) : (
            !header && profile !== "F" && <Profile option={profile} />
          )}
          {(header || profile === "C" || profile === "F") && settingsRow}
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
            Choose a profile layout, then try the sidebar open and closed. The
            URL remembers your selection.
          </p>
          <fieldset className="mt-6 space-y-2">
            <legend className="mb-2 text-sm font-semibold">
              Profile layout
            </legend>
            {layouts.map(([key, title, description]) => (
              <div
                key={key}
                className={cn(
                  "flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border px-3 py-2",
                  profile === key && "border-primary/40 bg-primary/5",
                )}
              >
                <div className="grid w-44">
                  <Button
                    variant={profile === key ? "default" : "outline"}
                    aria-pressed={profile === key}
                    onClick={() => {
                      void setProfile(key);
                      if (isMobile) setOpenMobile(true);
                    }}
                  >
                    {key} · {title}
                  </Button>
                </div>
                <span className="text-sm text-muted-foreground">
                  {description}
                </span>
              </div>
            ))}
          </fieldset>
          <p className="mt-4 text-sm leading-6 text-muted-foreground">
            Navigation stays in this preview. Account actions use your signed-in
            account.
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
