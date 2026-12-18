"use client";

import { useState } from "react";
import {
  ChevronRight,
  ChevronsUpDown,
  Ellipsis,
  Settings,
  HouseHeart,
  LayoutDashboard,
  PanelsTopLeft,
  Grid2X2,
  Compass,
  Gauge,
  CalendarDays,
  CalendarRange,
  CalendarClock,
  CalendarCheck,
  Calendar,
  CalendarPlus,
  ArrowLeftRight,
  Repeat2,
  HandHelping,
  ClipboardList,
  CalendarArrowUp,
  RefreshCw,
  GraduationCap,
  Library,
  School,
  Presentation,
  NotebookPen,
  BookMarked,
  UsersRound,
  ContactRound,
  Contact,
  IdCard,
  UserRoundCog,
  UserCheck,
  Settings2,
  SlidersHorizontal,
  Cog,
  Bolt,
  Wrench,
  SlidersVertical,
  type LucideIcon,
} from "lucide-react";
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
import { parseAsString, useQueryState, useQueryStates } from "nuqs";

const options = [
  "A · Compact",
  "B · Profile card",
  "C · Split controls",
  "D · Header avatar",
] as const;

function Profile({ option }: { option: (typeof options)[number] }) {
  const { user } = useAuth();
  const { isMobile, open } = useSidebar();
  const compact = !isMobile && !open;
  const image = useImageUrl(user?.image);
  const name = [user?.name, user?.lastName].filter(Boolean).join(" ");
  const card = option === options[1];
  const header = option === options[3];
  const Arrow = card
    ? ChevronRight
    : option === options[2]
      ? Ellipsis
      : ChevronsUpDown;
  return (
    <SettingsDropdown>
      <span
        className={cn(
          "flex items-center gap-2 rounded-lg text-left hover:bg-sidebar-accent group-focus-visible/account:outline-2 group-focus-visible/account:outline-primary group-data-[popup-open]/account:bg-sidebar-accent",
          header || compact ? "p-1" : "p-2",
          card && !compact && "bg-card shadow-sm",
        )}
      >
        <UserAvatar
          src={image}
          fallbackText={name}
          size={card && !compact ? "md" : "default"}
        />
        {!header && !compact && (
          <>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{name}</span>
              {card && (
                <span className="block truncate text-xs text-muted-foreground">
                  {user?.email}
                </span>
              )}
            </span>
            <Arrow className="size-4 shrink-0 text-muted-foreground" />
          </>
        )}
      </span>
    </SettingsDropdown>
  );
}

const alternatives: Record<string, LucideIcon[]> = {
  "/": [HouseHeart, LayoutDashboard, PanelsTopLeft, Grid2X2, Compass, Gauge],
  "/schedule": [
    CalendarDays,
    CalendarRange,
    CalendarClock,
    CalendarCheck,
    Calendar,
    CalendarPlus,
  ],
  "/coverage": [
    ArrowLeftRight,
    Repeat2,
    HandHelping,
    ClipboardList,
    CalendarArrowUp,
    RefreshCw,
  ],
  "/classes": [
    GraduationCap,
    Library,
    School,
    Presentation,
    NotebookPen,
    BookMarked,
  ],
  "/members": [
    UsersRound,
    ContactRound,
    Contact,
    IdCard,
    UserRoundCog,
    UserCheck,
  ],
  "/settings": [
    Settings2,
    SlidersHorizontal,
    Cog,
    Bolt,
    Wrench,
    SlidersVertical,
  ],
};

const pages = [
  ...navbarItems,
  { href: "/settings", label: "Settings", icon: Settings },
].map(({ href, label, icon }) => ({
  key: href === "/settings" ? "settingsIcon" : href.slice(1) || "home",
  label,
  icons: [icon, ...(alternatives[href] ?? [])],
  icon,
}));
const iconParams = Object.fromEntries(
  pages.map(({ key }) => [key, parseAsString]),
);

function Preview() {
  const [profile, setProfile] = useState<(typeof options)[number]>(options[0]);
  const [choices, setChoices] = useQueryStates(iconParams);
  const previews = pages.map((page) => {
    const chosen =
      page.icons.find((icon) => icon.displayName === choices[page.key]) ??
      page.icon;
    return { ...page, Icon: chosen };
  });
  const SettingsIcon = previews.at(-1)?.Icon ?? Settings;
  const [selected, setSelected] = useState(0);
  const [, setSettings] = useQueryState("settings", settingsTabParser);
  const { open, isMobile, setOpenMobile } = useSidebar();
  const header = profile === options[3];
  const compact = !isMobile && !open;
  return (
    <>
      <Sidebar collapsible="icon">
        <SidebarHeader>
          <div className="flex items-center">
            <div className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden group-data-[state=collapsed]:invisible">
              {header && !compact ? (
                <Profile option={profile} />
              ) : (
                <Logo className="size-8 shrink-0" />
              )}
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
          {header && compact && <Profile option={profile} />}
        </SidebarHeader>
        <SidebarContent>
          <SidebarGroup>
            <nav aria-label="Preview navigation">
              <SidebarMenu>
                {previews
                  .slice(0, navbarItems.length)
                  .map(({ label, Icon }, index) => (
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
                        <Icon strokeWidth={selected === index ? 2.25 : 2} />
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
          {!header && <Profile option={profile} />}
          {(header || profile === options[2]) && (
            <SidebarMenuButton
              tooltip="Settings"
              aria-label="Settings"
              onClick={() => {
                setOpenMobile(false);
                void setSettings("profile");
              }}
            >
              <SettingsIcon />
              <span className="group-data-[state=collapsed]:hidden">
                Settings
              </span>
            </SidebarMenuButton>
          )}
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
            Choose an icon for each page. The URL saves your icon choices.
          </p>
          <div className="mt-5 divide-y rounded-xl border bg-card px-5 shadow-xs">
            <fieldset className="py-5">
              <legend className="float-left mb-3 w-full text-sm font-semibold">
                Profile layout
              </legend>
              <div className="flex clear-both flex-wrap gap-2">
                {options.map((option) => (
                  <Button
                    key={option}
                    size="sm"
                    variant={profile === option ? "default" : "outline"}
                    aria-pressed={profile === option}
                    onClick={() => setProfile(option)}
                  >
                    {option}
                  </Button>
                ))}
              </div>
            </fieldset>
            {previews.map(({ key, label, icons, Icon: chosen }) => (
              <div
                key={key}
                role="group"
                aria-label={label + " icons"}
                className="flex flex-wrap items-center justify-between gap-2 py-3"
              >
                <div className="min-w-40">
                  <p className="text-sm font-medium">{label}</p>
                  <p className="text-xs text-muted-foreground">
                    {chosen.displayName}
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {icons.map((Icon) => {
                    const name = Icon.displayName ?? "";
                    return (
                      <Button
                        key={name}
                        size="icon-sm"
                        aria-label={label + " · " + name}
                        aria-pressed={Icon === chosen}
                        variant={Icon === chosen ? "default" : "outline"}
                        onClick={() =>
                          void setChoices({
                            [key]: Icon === icons[0] ? null : name,
                          })
                        }
                      >
                        <Icon />
                      </Button>
                    );
                  })}
                </div>
              </div>
            ))}
            <div className="flex items-center justify-between gap-3 py-3">
              <span className="text-xs text-muted-foreground">
                Settings appears in layouts C and D.
              </span>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => void setChoices(null)}
              >
                Reset icons
              </Button>
            </div>
          </div>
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
