"use client";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { Bell, Clock, LockKeyhole, User, X } from "lucide-react";
import { useQueryStates } from "nuqs";
import { useRef, useState } from "react";
import { AvailabilitySettingsContent } from "./pages/availability/availability-settings-content";
import { useAvailabilityDrafts } from "./pages/availability/use-availability-drafts";
import { settingsParsers, type SettingsTab } from "./settings-params";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../ui/tabs";
import { NotificationsSettingsContent } from "./pages/notifications-settings-content";
import { ProfileSettingsContent } from "./pages/profile/profile-settings-content";
import { SecuritySettingsContent } from "./pages/security-settings-content";
import type { Permissions } from "@/lib/auth/extensions/permissions";
import { WithPermission } from "../utils/with-permission";
import { SettingsTabHeader } from "./settings-tab-header";

export function SettingsDialog() {
  const [{ settings: activeTab }, setSettings] =
    useQueryStates(settingsParsers);
  const edits = useAvailabilityDrafts();
  const { unsavedIds, savingIds, discardOnClose } = edits;
  const hasUnsaved = unsavedIds.length > 0;
  const [isConfirmingClose, setIsConfirmingClose] = useState(false);
  // Snapshot consent before the close animation. A save that fails during it
  // must keep its draft.
  const agreedToDiscard = useRef<string[]>([]);
  const guard = useUnsavedChangesGuard(activeTab !== null && hasUnsaved, {
    // Pending saves and failed drafts survive closing Settings, but not a reload.
    warnOnReload: hasUnsaved || savingIds.length > 0,
  });

  const settingsItems = [
    {
      id: "profile",
      label: "Profile",
      description: "Edit how your profile appears across Neuron.",
      icon: User,
      content: <ProfileSettingsContent />,
    },
    {
      id: "availability",
      label: "Availability",
      icon: Clock,
      permissions: {
        permission: { "volunteer-profile": ["update", "view"] },
      } satisfies Permissions,
      content: <AvailabilitySettingsContent edits={edits} />,
    },
    {
      id: "notifications",
      label: "Notifications",
      description: "Choose which activity updates you receive by email.",
      icon: Bell,
      content: <NotificationsSettingsContent />,
    },
    {
      id: "security",
      label: "Security",
      description: "Manage your password and active sessions.",
      icon: LockKeyhole,
      content: <SecuritySettingsContent />,
    },
  ];

  const close = () => void setSettings(null);
  const handleOpenChange = (open: boolean) => {
    if (open) {
      void setSettings({ settings: activeTab ?? "profile" });
    } else if (hasUnsaved) {
      setIsConfirmingClose(true);
    } else {
      close();
    }
  };

  const closeButton = (
    <Button
      onClick={() => handleOpenChange(false)}
      variant="sidebar"
      aria-label="Close settings"
      size="icon"
    >
      <X />
    </Button>
  );

  return (
    <Dialog
      open={activeTab !== null}
      onOpenChange={handleOpenChange}
      onOpenChangeComplete={(open) => {
        if (open) return;
        discardOnClose(agreedToDiscard.current);
        agreedToDiscard.current = [];
      }}
    >
      <DialogContent
        showCloseButton={false}
        padding="none"
        className="sm:max-w-[min(calc(100vw-2rem),48rem)] not-md:h-[calc(100dvh-2rem)] md:h-[60vh] md:max-h-[85lvh] flex flex-col"
        contentClassName="h-full overflow-hidden min-h-0 flex flex-col"
      >
        <Tabs
          variant="sidebar"
          value={activeTab ?? "profile"}
          onValueChange={(value) =>
            void setSettings({ settings: value as SettingsTab })
          }
          className="flex min-h-0 flex-1 flex-col md:grid md:grid-cols-[180px_1fr] md:grid-rows-[1fr] h-full"
        >
          <div className="not-sm:sticky not-sm:top-0">
            <header className="md:hidden flex items-center justify-between h-13 px-3">
              <DialogTitle>Settings</DialogTitle>
              {closeButton}
            </header>
            <TabsList variant="sidebar">
              <div className="not-md:hidden px-0.5 py-2">{closeButton}</div>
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
              {/* A tab with a sticky footer gets scroll padding, so a control
                  focused near the bottom isn't scrolled behind it. */}
              <TabsContent
                className="m-0 min-h-0 overflow-auto has-data-[slot=settings-footer]:scroll-pb-20"
                value={item.id}
              >
                <div className="flex flex-col gap-4 p-4 pt-6">
                  {item.description && (
                    <SettingsTabHeader
                      title={item.label}
                      description={item.description}
                    />
                  )}
                  {item.content}
                </div>
              </TabsContent>
            </WithPermission>
          ))}
        </Tabs>
      </DialogContent>
      <AlertDialog
        open={isConfirmingClose || guard.isOpen}
        onOpenChange={(open) => {
          if (open) return;
          setIsConfirmingClose(false);
          guard.cancel();
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Discard unsaved availability?</AlertDialogTitle>
            <AlertDialogDescription>
              Your availability changes haven&apos;t been saved. Closing
              Settings will discard them.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep editing</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              // Leaving by Back or a link carries on there; the URL change
              // then closes Settings and clears the drafts.
              onClick={() => {
                agreedToDiscard.current = unsavedIds;
                if (guard.isOpen) guard.confirm();
                else close();
              }}
            >
              Discard changes
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Dialog>
  );
}
