"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import {
  PageLayoutHeaderContent,
  PageLayoutHeaderTitle,
} from "@/components/page-layout";
import { TermSelect } from "./term-select";

type ClassesWorkspaceHeaderProps = {
  view: "classes" | "planning";
  termId: string | null;
  termName?: string;
  category?: string | null;
  hasTerms?: boolean;
  onSelectTerm: (termId: string) => void;
};

/** Planning is a term-scoped administration task within Classes. */
export function ClassesWorkspaceHeader({
  view,
  termId,
  termName,
  category,
  hasTerms = true,
  onSelectTerm,
}: ClassesWorkspaceHeaderProps) {
  return (
    <PageLayoutHeaderContent>
      {view === "planning" && (
        <>
          <Link
            href={{
              pathname: "/classes",
              query: { term: termId },
              hash: category ?? undefined,
            }}
            className="flex items-center gap-1.5 rounded-sm text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
            aria-label="Back to classes"
          >
            <ArrowLeft className="size-4" />
            Classes
          </Link>
          <span aria-hidden="true" className="text-muted-foreground">
            /
          </span>
        </>
      )}
      <PageLayoutHeaderTitle>
        {view === "planning" ? "Volunteer planning" : "Classes"}
      </PageLayoutHeaderTitle>
      {hasTerms && (
        <TermSelect
          selectedTermId={termId}
          selectedTermName={termName}
          onSelectTerm={onSelectTerm}
          disableIfSingle
          className="self-justify-end"
        />
      )}
    </PageLayoutHeaderContent>
  );
}
