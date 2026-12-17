import type { Route } from "next";
import { usePublicConfig } from "@/lib/public-config";
import type { SingleClass } from "@/models/class";
import type { Term } from "@/models/term";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction,
} from "@/components/ui/alert-dialog";
import {
  PageLayout,
  PageLayoutContent,
  PageLayoutHeader,
  PageLayoutHeaderContent,
  PageLayoutHeaderTitle,
} from "../../page-layout";
import { ClassFormActions } from "./class-form-actions";
import { ClassFormProvider, useClassForm } from "./class-form-provider";
import { ClassGeneralSection } from "./content/class-general-section";
import { ClassSchedulesSection } from "./content/class-schedules-sections";
import { useClassUpsert } from "./hooks/use-class-upsert";
import { classToFormValues } from "./utils";
import { ClassFormShellSkeleton } from "./class-form-shell-skeleton";

export function ClassEditShell({
  editingClass,
  currentTerm,
  queryTermId,
  isLoading,
}: {
  editingClass?: SingleClass;
  currentTerm?: Term;
  queryTermId: string | null;
  isLoading: boolean;
}) {
  const isEditing = !!editingClass;
  const publicConfig = usePublicConfig();
  const initial = classToFormValues(editingClass, publicConfig);
  // Same resolution as useClassUpsert's create path.
  const termId =
    editingClass?.termId ??
    (!queryTermId || queryTermId === "current" ? currentTerm?.id : queryTermId);

  const { onSubmit, isPending, handleSaveAndPublish } = useClassUpsert({
    isEditing,
    editingClass,
    currentTerm,
    queryTermId,
  });

  return (
    <ClassFormProvider
      initial={initial}
      onSubmit={onSubmit}
      isEditing={isEditing}
      editingClassId={editingClass?.id}
      termId={termId}
      isClassPublished={isEditing && (editingClass?.published ?? false)}
    >
      <ClassEditorLayout
        isEditing={isEditing}
        isLoading={isLoading}
        isPending={isPending}
        handleSaveAndPublish={handleSaveAndPublish}
      />
    </ClassFormProvider>
  );
}

function ClassEditorLayout({
  isEditing,
  isLoading,
  isPending,
  handleSaveAndPublish,
}: {
  isEditing: boolean;
  isLoading: boolean;
  isPending: boolean;
  handleSaveAndPublish: () => void;
}) {
  const router = useRouter();
  const {
    form: {
      formState: { isDirty },
    },
  } = useClassForm();
  const [destination, setDestination] = useState<string | null>(null);
  const warn = isDirty || isPending;

  useEffect(() => {
    if (!warn) return;
    const beforeUnload = (event: BeforeUnloadEvent) => event.preventDefault();
    // Catch sidebar links before Next handles client-side navigation.
    const onClick = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      )
        return;
      const link =
        event.target instanceof Element
          ? event.target.closest("a[href]")
          : null;
      if (
        !(link instanceof HTMLAnchorElement) ||
        (link.target && link.target !== "_self") ||
        link.hasAttribute("download") ||
        link.origin !== location.origin ||
        (link.pathname === location.pathname && link.search === location.search)
      )
        return;
      event.preventDefault();
      event.stopPropagation();
      setDestination(link.href);
    };
    window.addEventListener("beforeunload", beforeUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [warn]);

  return (
    <PageLayout>
      <AlertDialog
        open={destination !== null}
        onOpenChange={(open) => {
          if (!open) setDestination(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Leave without saving</AlertDialogTitle>
            <AlertDialogDescription>
              You have unsaved changes to this class. If you leave now, they
              will be lost.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Stay</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                if (destination === "back") router.back();
                else if (destination) router.push(destination as Route);
              }}
            >
              Leave without saving
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <PageLayoutHeader border="scroll">
        <PageLayoutHeaderContent
          showBackButton
          onBack={warn ? () => setDestination("back") : undefined}
          hideInbox
        >
          <PageLayoutHeaderTitle>
            {isEditing ? "Edit Class" : "Create Class"}
          </PageLayoutHeaderTitle>
          {!isLoading && (
            <ClassFormActions
              isPending={isPending}
              onSaveAndPublish={handleSaveAndPublish}
            />
          )}
        </PageLayoutHeaderContent>
      </PageLayoutHeader>

      <PageLayoutContent>
        <div className="flex flex-col gap-8 p-9 pt-4">
          {isLoading ? (
            <ClassFormShellSkeleton />
          ) : (
            <>
              <ClassGeneralSection />
              <ClassSchedulesSection />
            </>
          )}
        </div>
      </PageLayoutContent>
    </PageLayout>
  );
}
