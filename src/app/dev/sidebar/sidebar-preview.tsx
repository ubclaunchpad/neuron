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
import { useQueryState } from "nuqs";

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

const styles = ["Outline", "Tint", "Solid"] as const;

function usePreviewChoice<T extends string>(choices: readonly T[]) {
  const [chosen, setChosen] = useState(choices[0]!);
  const [hover, setHover] = useState<T>();
  return {
    value: hover ?? chosen,
    buttons: choices.map((choice) => (
      <Button
        key={choice}
        variant={chosen === choice ? "default" : "outline"}
        size="sm"
        aria-pressed={chosen === choice}
        onPointerEnter={(event) => {
          if (event.pointerType === "mouse") setHover(choice);
        }}
        onPointerLeave={() => setHover(undefined)}
        onClick={() => setChosen(choice)}
      >
        {choice}
      </Button>
    )),
  };
}

function Preview() {
  const profile = usePreviewChoice(options);
  const icons = usePreviewChoice(styles);
  const [selected, setSelected] = useState(0);
  const [, setSettings] = useQueryState("settings", settingsTabParser);
  const { open, isMobile, setOpenMobile } = useSidebar();
  const header = profile.value === options[3];
  const compact = !isMobile && !open;
  const iconProps = {
    fill: icons.value === "Outline" ? "none" : "currentColor",
    fillOpacity: icons.value === "Tint" ? 0.2 : 1,
  };
  return (
    <>
      <Sidebar collapsible="icon">
        <SidebarHeader>
          <div className="flex items-center">
            <div className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden group-data-[state=collapsed]:invisible">
              {header && !compact ? (
                <Profile option={profile.value} />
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
          {header && compact && <Profile option={profile.value} />}
        </SidebarHeader>
        <SidebarContent>
          <SidebarGroup>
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
                      <Icon {...iconProps} />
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
          {!header && <Profile option={profile.value} />}
          {(header || profile.value === options[2]) && (
            <SidebarMenuButton
              tooltip="Settings"
              aria-label="Settings"
              onClick={() => {
                setOpenMobile(false);
                void setSettings("profile");
              }}
            >
              <Settings {...iconProps} />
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
        <div className="mx-auto max-w-2xl px-5 py-10 sm:py-16">
          <p className="text-xs font-semibold uppercase tracking-widest text-primary">
            Neuron · Development
          </p>
          <h2 className="mt-2 font-display text-2xl font-semibold">
            Sidebar preview
          </h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            Hover to preview a style. Click to keep it. Use the sidebar toggle
            to try the compact rail or mobile drawer.
          </p>
          <div className="mt-7 divide-y rounded-xl border bg-card px-5 shadow-xs">
            <fieldset className="py-5">
              <legend className="float-left mb-3 w-full text-sm font-semibold">
                Profile layout
              </legend>
              <div className="flex clear-both flex-wrap gap-2">
                {profile.buttons}
              </div>
            </fieldset>
            <fieldset className="py-5">
              <legend className="float-left mb-3 w-full text-sm font-semibold">
                Navigation icons
              </legend>
              <div className="flex clear-both flex-wrap gap-2">
                {icons.buttons}
              </div>
            </fieldset>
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
