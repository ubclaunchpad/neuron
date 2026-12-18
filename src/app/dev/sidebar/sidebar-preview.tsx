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
import { SidebarMenuButton, SidebarProvider } from "@/components/ui/sidebar";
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
          header ? "p-1" : "p-2",
          card && "bg-card shadow-sm",
        )}
      >
        <UserAvatar
          src={image}
          fallbackText={name}
          size={card ? "md" : "default"}
        />
        {!header && (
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

export function SidebarPreview() {
  const [fill, setFill] = useState("Outline");
  const [selected, setSelected] = useState(0);
  const [, setSettings] = useQueryState("settings", settingsTabParser);
  return (
    <SidebarProvider>
      <main className="mx-auto w-full max-w-5xl px-4 py-10 sm:px-8">
        <p className="text-xs font-semibold uppercase tracking-widest text-primary">
          Neuron · Development
        </p>
        <h1 className="mt-2 font-display text-2xl font-semibold">
          Sidebar profiles
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Try each account menu at the same 208px width. Menu actions use your
          signed-in account.
        </p>
        <div className="my-6 flex flex-wrap items-center gap-2">
          <span className="mr-2 text-sm font-medium">Selected icon</span>
          {["Outline", "Tint", "Solid"].map((mode) => (
            <Button
              key={mode}
              size="sm"
              variant={fill === mode ? "default" : "outline"}
              aria-pressed={fill === mode}
              onClick={() => setFill(mode)}
            >
              {mode}
            </Button>
          ))}
        </div>
        <div className="flex flex-wrap gap-6">
          {options.map((option) => (
            <section key={option} className="w-52">
              <h2 className="mb-3 text-sm font-semibold">{option}</h2>
              <div className="flex h-96 flex-col rounded-xl bg-sidebar p-2 ring-1 ring-border">
                <div className="mb-3 flex h-12 items-center gap-2 px-1">
                  <Logo className="size-8" />
                  <span className="flex-1 font-display text-lg font-semibold text-primary">
                    Neuron
                  </span>
                  {option === options[3] && <Profile option={option} />}
                </div>
                <div className="flex flex-col gap-0.5">
                  {navbarItems.map(({ label, icon: Icon }, index) => (
                    <SidebarMenuButton
                      key={label}
                      isActive={selected === index}
                      aria-pressed={selected === index}
                      onClick={() => setSelected(index)}
                    >
                      <Icon
                        fill={
                          selected === index && fill !== "Outline"
                            ? "currentColor"
                            : "none"
                        }
                        fillOpacity={fill === "Tint" ? 0.2 : 1}
                      />
                      <span>{label}</span>
                    </SidebarMenuButton>
                  ))}
                </div>
                <div className="mt-auto flex flex-col gap-1">
                  {option === options[2] && (
                    <div className="mb-1 border-t pt-2" />
                  )}
                  {option !== options[3] && <Profile option={option} />}
                  {(option === options[2] || option === options[3]) && (
                    <Button
                      variant="sidebar"
                      size="sm"
                      onClick={() => void setSettings("profile")}
                    >
                      <Settings />
                      <span className="flex-1 text-left">Settings</span>
                    </Button>
                  )}
                </div>
              </div>
            </section>
          ))}
        </div>
        <p className="mt-6 text-sm text-muted-foreground">
          Select a navigation row to compare that icon in all four layouts.
          Solid fill can obscure details in outline icons.
        </p>
      </main>
      <SettingsDialog />
    </SidebarProvider>
  );
}
