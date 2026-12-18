"use client";

import {
  PageLayoutHeaderContent,
  PageLayoutHeaderTitle,
} from "@/components/page-layout";
import { usePermission } from "@/hooks/use-permission";
import { TermSelect } from "./term-select";

type ClassesWorkspaceHeaderProps = {
  termId: string | null;
  hasTerms?: boolean;
  onSelectTerm: (termId: string) => void;
};

export function ClassesWorkspaceHeader({
  termId,
  hasTerms = true,
  onSelectTerm,
}: ClassesWorkspaceHeaderProps) {
  const canCreateTerm = usePermission({ permission: { terms: ["create"] } });

  return (
    <PageLayoutHeaderContent>
      <PageLayoutHeaderTitle>Classes</PageLayoutHeaderTitle>
      {hasTerms && (
        <TermSelect
          selectedTermId={termId}
          onSelectTerm={onSelectTerm}
          disableIfSingle={!canCreateTerm}
          className="self-justify-end"
        />
      )}
    </PageLayoutHeaderContent>
  );
}
