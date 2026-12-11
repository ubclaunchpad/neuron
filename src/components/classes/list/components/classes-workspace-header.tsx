"use client";

import Link from "next/link";
import NiceModal from "@ebay/nice-modal-react";
import { ChevronDown, Edit, List, Plus, Settings2, Users } from "lucide-react";
import { TermFormDialog } from "../content/term-form/term-form-dialog";
import { Button } from "@/components/primitives/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  PageLayoutHeaderContent,
  PageLayoutHeaderTitle,
} from "@/components/page-layout";
import { usePermission } from "@/hooks/use-permission";
import { TermSelect } from "./term-select";

type ClassesWorkspaceHeaderProps = {
  view: "classes" | "planning";
  termId: string | null;
  termName?: string;
  category?: string | null;
  hasTerms?: boolean;
  onSelectTerm: (termId: string) => void;
};

/** Term-scoped administration stays together across browsing and planning. */
export function ClassesWorkspaceHeader({
  view,
  termId,
  termName,
  category,
  hasTerms = true,
  onSelectTerm,
}: ClassesWorkspaceHeaderProps) {
  const canManageTerms = usePermission({ permission: { terms: ["create"] } });
  const canCreateClasses = usePermission({
    permission: { classes: ["create"] },
  });
  const canPlan = usePermission({ permission: { classes: ["update"] } });
  const hasAdminActions =
    canManageTerms || (!!termId && (canCreateClasses || canPlan));

  return (
    <>
      <PageLayoutHeaderContent className={hasAdminActions ? "pb-4" : undefined}>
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
      {hasAdminActions && (
        <div className="px-9 pb-5">
          <div
            role="group"
            aria-label="Class and term administration"
            className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/30 p-2"
          >
            <span className="mr-auto px-1 text-xs font-medium text-muted-foreground max-sm:basis-full">
              Administration
            </span>
            {termId && canCreateClasses && (
              <Button
                size="sm"
                href={{ pathname: "/classes/edit", query: { term: termId } }}
                startIcon={<Plus />}
              >
                Create Class
              </Button>
            )}
            {termId && canPlan && (
              <Button asChild variant="outline" size="sm">
                <Link
                  href={
                    view === "planning"
                      ? {
                          pathname: "/classes",
                          query: { term: termId },
                          hash: category ?? undefined,
                        }
                      : {
                          pathname: "/classes/assignments",
                          query: {
                            term: termId,
                            category: category ?? undefined,
                          },
                        }
                  }
                >
                  {view === "planning" ? <List /> : <Users />}
                  {view === "planning" ? "Class list" : "Volunteer planning"}
                </Link>
              </Button>
            )}
            {canManageTerms && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="sm"
                    startIcon={<Settings2 />}
                    endIcon={<ChevronDown />}
                  >
                    Term tools
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  {termId && (
                    <DropdownMenuItem
                      onSelect={() =>
                        NiceModal.show(TermFormDialog, {
                          editingId: termId,
                          onCreated: onSelectTerm,
                        })
                      }
                    >
                      <Edit />
                      Manage selected term
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem
                    onSelect={() =>
                      NiceModal.show(TermFormDialog, {
                        editingId: null,
                        onCreated: onSelectTerm,
                      })
                    }
                  >
                    <Plus />
                    Create Term
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        </div>
      )}
    </>
  );
}
