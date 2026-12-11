import NiceModal from "@ebay/nice-modal-react";
import ClassIcon from "@public/assets/icons/nav/classes.svg";
import { CalendarOffIcon, Plus } from "lucide-react";
import { Button } from "../../ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "../../ui/empty";
import { useClassesPage } from "./class-list-view";
import { TermFormDialog } from "./content/term-form/term-form-dialog";
import { usePermission } from "@/hooks/use-permission";

export function ClassesEmptyView() {
  const canCreateClasses = usePermission({
    permission: { classes: ["create"] },
  });
  const canCreateTerms = usePermission({ permission: { terms: ["create"] } });
  const { hasTerms, setSelectedTermId } = useClassesPage();

  if (hasTerms ? !canCreateClasses : !canCreateTerms) {
    return hasTerms ? "No classes found." : "No terms found.";
  }

  return (
    <Empty>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          {hasTerms ? <ClassIcon /> : <CalendarOffIcon />}
        </EmptyMedia>
        <EmptyTitle>No {hasTerms ? "Classes" : "Terms"} Yet</EmptyTitle>
        <EmptyDescription>
          {hasTerms
            ? "Use Create Class above to add your first class for this term."
            : "You haven't created any terms yet. Get started by creating your first term."}
        </EmptyDescription>
      </EmptyHeader>
      {!hasTerms && (
        <EmptyContent>
          <Button
            onClick={() =>
              NiceModal.show(TermFormDialog, {
                editingId: null,
                onCreated: setSelectedTermId,
              })
            }
            variant="outline"
          >
            <Plus />
            <span>Create Term</span>
          </Button>
        </EmptyContent>
      )}
    </Empty>
  );
}
