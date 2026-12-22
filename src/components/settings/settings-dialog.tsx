"use client";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Bell, Clock, LockKeyhole, User, X } from "lucide-react";
import { parseAsStringEnum, useQueryState } from "nuqs";
import { AvailabilitySettingsContent } from "./pages/availability/availability-settings-content";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../ui/tabs";
import { NotificationsSettingsContent } from "./pages/notifications-settings-content";
import { ProfileSettingsContent } from "./pages/profile/profile-settings-content";
import { SecuritySettingsContent } from "./pages/security-settings-content";
import type { Permissions } from "@/lib/auth/extensions/permissions";
import { WithPermission } from "../utils/with-permission";

export const SETTINGS_TABS = [
  "profile",
  "availability",
  "notifications",
  "security",
] as const;

export type SettingsTab = (typeof SETTINGS_TABS)[number];

export const settingsTabParser = parseAsStringEnum<SettingsTab>([
  ...SETTINGS_TABS,
]);

const settingsItems = [
  {
    id: "profile",
    label: "Profile",
    description: "Edit how your profile appears across Neuron.",
    icon: User,
    content: ProfileSettingsContent,
  },
  {
    id: "availability",
    label: "Availability",
    description: "Configure times when you are available for class placement.",
    icon: Clock,
    permissions: {
      permission: { "volunteer-profile": ["update", "view"] },
    } satisfies Permissions,
    content: AvailabilitySettingsContent,
  },
  {
    id: "notifications",
    label: "Notifications",
    description: "Choose which activity updates you receive by email.",
    icon: Bell,
    content: NotificationsSettingsContent,
  },
  {
    id: "security",
    label: "Security",
    description: "Manage your password and active sessions.",
    icon: LockKeyhole,
    content: SecuritySettingsContent,
  },
];

export function SettingsDialog() {
  const [activeTab, setActiveTab] = useQueryState(
    "settings",
    settingsTabParser,
  );

  const handleOpenChange = (open: boolean) => {
    void setActiveTab(open ? (activeTab ?? "profile") : null);
  };

  return (
    <Dialog open={activeTab !== null} onOpenChange={handleOpenChange}>
      <DialogContent
        showCloseButton={false}
        padding="none"
        className="sm:max-w-[min(calc(100vw-2rem),48rem)] not-md:h-[calc(100dvh-2rem)] md:h-[60vh] md:max-h-[85lvh] flex flex-col"
        contentClassName="h-full overflow-hidden min-h-0 flex flex-col"
      >
        <Tabs
          variant="sidebar"
          value={activeTab ?? "profile"}
          onValueChange={(value) => void setActiveTab(value as SettingsTab)}
          className="flex min-h-0 flex-1 flex-col md:grid md:grid-cols-[180px_1fr] md:grid-rows-[1fr] h-full"
        >
          <div className="not-sm:sticky not-sm:top-0">
            <header className="md:hidden flex items-center justify-between h-13 px-3">
              <DialogTitle>Settings</DialogTitle>
              <Button
                onClick={() => void setActiveTab(null)}
                variant="sidebar"
                aria-label="Close settings"
                size="icon"
              >
                <X />
              </Button>
            </header>
            <TabsList variant="sidebar">
              <div className="not-md:hidden px-0.5 py-2">
                <Button
                  onClick={() => void setActiveTab(null)}
                  variant="sidebar"
                  aria-label="Close settings"
                  size="icon"
                >
                  <X />
                </Button>
              </div>
              {settingsItems.map((item) => (
                <WithPermission key={item.id} permissions={item.permissions}>
                  <TabsTrigger variant="sidebar" value={item.id}>
                    <item.icon />
                    <span>{item.label}</span>
                  </TabsTrigger>
                </WithPermission>
              ))}
            </TabsList>
          </div>

          {settingsItems.map((item) => (
            <WithPermission key={item.id} permissions={item.permissions}>
              <TabsContent
                className="m-0 min-h-0 overflow-auto"
                value={item.id}
              >
                <div className="flex flex-col gap-4 p-4 pt-2">
                  <DialogHeader className="text-left">
                    <DialogTitle>{item.label}</DialogTitle>
                    {item.description && (
                      <DialogDescription>{item.description}</DialogDescription>
                    )}
                  </DialogHeader>
                  <item.content />
                </div>
              </TabsContent>
            </WithPermission>
          ))}
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
