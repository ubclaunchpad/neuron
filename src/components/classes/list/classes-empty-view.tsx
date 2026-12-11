import ClassIcon from "@public/assets/icons/nav/classes.svg";
import { CalendarOffIcon } from "lucide-react";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "../../ui/empty";
import { useClassesPage } from "./class-list-view";
import { usePermission } from "@/hooks/use-permission";

export function ClassesEmptyView() {
  const canCreateClasses = usePermission({
    permission: { classes: ["create"] },
  });
  const canManageTerms = usePermission({ permission: { terms: ["create"] } });
  const { hasTerms } = useClassesPage();

  if (!(hasTerms ? canCreateClasses : canManageTerms)) {
    return "No classes found.";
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
            ? "Use Create Class in the administration toolbar to add your first class to this term."
            : "Use Term tools in the administration toolbar to create your first term."}
        </EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}
