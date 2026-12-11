"use client";

import Link from "next/link";
import {
  PageLayoutHeaderContent,
  PageLayoutHeaderTitle,
} from "@/components/page-layout";
import { WithPermission } from "@/components/utils/with-permission";
import { usePermission } from "@/hooks/use-permission";
import { cn } from "@/lib/utils";
import { TermSelect } from "./term-select";

type ClassesWorkspaceHeaderProps = {
  view: "classes" | "planning";
  termId: string | null;
  termName?: string;
  category?: string | null;
  hasTerms?: boolean;
  onSelectTerm: (termId: string) => void;
};

/** Class browsing and volunteer planning share the same term context. */
export function ClassesWorkspaceHeader({
  view,
  termId,
  termName,
  category,
  hasTerms = true,
  onSelectTerm,
}: ClassesWorkspaceHeaderProps) {
  const canCreateTerm = usePermission({ permission: { terms: ["create"] } });
  const viewClass = (active: boolean) =>
    cn(
      "relative rounded-sm px-1 py-2 text-sm whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring",
      active &&
        "text-foreground after:absolute after:inset-x-1 after:bottom-0 after:h-0.5 after:rounded-full after:bg-primary",
    );

  return (
    <PageLayoutHeaderContent>
      <PageLayoutHeaderTitle>Classes</PageLayoutHeaderTitle>
      {termId && (
        <WithPermission permissions={{ permission: { classes: ["update"] } }}>
          <nav
            aria-label="Classes views"
            className="self-justify-start flex items-center gap-3 sm:ml-5"
          >
            <Link
              href={{
                pathname: "/classes",
                query: { term: termId },
                hash: category ?? undefined,
              }}
              aria-current={view === "classes" ? "page" : undefined}
              className={viewClass(view === "classes")}
            >
              Class list
            </Link>
            <Link
              href={{
                pathname: "/classes/assignments",
                query: { term: termId, category: category ?? undefined },
              }}
              aria-current={view === "planning" ? "page" : undefined}
              className={viewClass(view === "planning")}
            >
              Volunteer planning
            </Link>
          </nav>
        </WithPermission>
      )}
      {hasTerms && (
        <TermSelect
          selectedTermId={termId}
          selectedTermName={termName}
          onSelectTerm={onSelectTerm}
          disableIfSingle={!canCreateTerm}
          className="self-justify-end"
        />
      )}
    </PageLayoutHeaderContent>
  );
}
