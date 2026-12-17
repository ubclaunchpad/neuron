import { useFormState } from "react-hook-form";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { usePublicConfig } from "@/lib/public-config";
import type { SingleClass } from "@/models/class";
import type { Term } from "@/models/term";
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

  const { onSubmit, isPending, isSaved, handleSaveAndPublish } = useClassUpsert(
    {
      isEditing,
      editingClass,
      currentTerm,
      queryTermId,
    },
  );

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
        isSaved={isSaved}
        handleSaveAndPublish={handleSaveAndPublish}
      />
    </ClassFormProvider>
  );
}

function ClassEditorLayout({
  isEditing,
  isLoading,
  isPending,
  isSaved,
  handleSaveAndPublish,
}: {
  isEditing: boolean;
  isLoading: boolean;
  isPending: boolean;
  isSaved: boolean;
  handleSaveAndPublish: () => void;
}) {
  const {
    form: { control },
  } = useClassForm();
  const { isDirty } = useFormState({ control });
  const guard = useUnsavedChangesGuard(!isSaved && (isDirty || isPending));

  return (
    <PageLayout>
      <AlertDialog
        open={guard.isOpen}
        onOpenChange={(open) => {
          if (!open) guard.cancel();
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
            <AlertDialogAction variant="destructive" onClick={guard.confirm}>
              Leave without saving
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <PageLayoutHeader border="scroll">
        <PageLayoutHeaderContent showBackButton onBack={guard.onBack} hideInbox>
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
        <div className="flex flex-col gap-8 px-(--page-gutter) pt-0 pb-9">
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
