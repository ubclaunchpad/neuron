"use client";

import NiceModal from "@ebay/nice-modal-react";
import { ChevronDown, Edit, Plus, Users } from "lucide-react";
import Link from "next/link";
import {
  PageLayoutHeaderContent,
  PageLayoutHeaderTitle,
} from "@/components/page-layout";
import { Button } from "@/components/primitives/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { usePermission } from "@/hooks/use-permission";
import { cn } from "@/lib/utils";
import { clientApi } from "@/trpc/client";
import { TermFormDialog } from "../content/term-form/term-form-dialog";
import { TermSelect } from "./term-select";

type ClassesWorkspaceHeaderProps = {
  view: "classes" | "planning";
  termId: string | null;
  termName?: string;
  category?: string | null;
  hasTerms?: boolean;
  onSelectTerm: (termId: string) => void;
};

/** Class browsing and volunteer planning share the same term context and tools. */
export function ClassesWorkspaceHeader({
  view,
  termId,
  termName,
  category,
  hasTerms = true,
  onSelectTerm,
}: ClassesWorkspaceHeaderProps) {
  const canManageTerms = usePermission({ permission: { terms: ["create"] } });
  const canCreateClass = usePermission({ permission: { classes: ["create"] } });
  const canPlan = usePermission({ permission: { classes: ["update"] } });
  const hasTools = canManageTerms || canCreateClass || canPlan;
  const { data: terms } = clientApi.term.all.useQuery();
  const selectedTermName =
    terms?.find((term) => term.id === termId)?.name ?? termName;
  const classListHref = {
    pathname: "/classes",
    query: { term: termId },
    hash: category ?? undefined,
  };

  return (
    <PageLayoutHeaderContent
      showBackButton={view === "planning"}
      backHref={classListHref}
      backLabel="Back to class list"
    >
      <PageLayoutHeaderTitle>
        {view === "planning" ? "Volunteer planning" : "Classes"}
      </PageLayoutHeaderTitle>
      {hasTerms && (
        <div
          role="group"
          aria-label="Selected term and tools"
          className="self-justify-end flex min-w-0 max-w-full items-center"
        >
          <TermSelect
            selectedTermId={termId}
            selectedTermName={termName}
            onSelectTerm={onSelectTerm}
            className="min-w-0"
            triggerClassName={cn(hasTools && "rounded-r-none")}
          />
          {hasTools && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild disabled={!termId}>
                <Button
                  variant="outline"
                  className="h-9 rounded-l-none border-l-0 px-3 text-sm"
                  endIcon={<ChevronDown />}
                  aria-label={
                    selectedTermName
                      ? `Term tools for ${selectedTermName}`
                      : "Term tools"
                  }
                >
                  Term tools
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                className="w-72 max-w-[calc(100vw-2rem)]"
              >
                {(canCreateClass || canPlan) && (
                  <DropdownMenuGroup>
                    <DropdownMenuLabel className="truncate">
                      {selectedTermName ?? "Selected term"}
                    </DropdownMenuLabel>
                    {canCreateClass && (
                      <DropdownMenuItem
                        render={
                          <Link
                            href={{
                              pathname: "/classes/edit",
                              query: { term: termId },
                            }}
                          />
                        }
                        className="items-start gap-3 p-2"
                      >
                        <Plus className="mt-0.5" />
                        <span>
                          <span className="block">Create Class</span>
                          <span className="block text-xs text-muted-foreground">
                            Add a class to this term
                          </span>
                        </span>
                      </DropdownMenuItem>
                    )}
                    {canPlan && (
                      <DropdownMenuItem
                        render={
                          <Link
                            href={{
                              pathname: "/classes/assignments",
                              query: {
                                term: termId,
                                category: category ?? undefined,
                              },
                            }}
                            aria-current={
                              view === "planning" ? "page" : undefined
                            }
                          />
                        }
                        className="items-start gap-3 p-2"
                      >
                        <Users className="mt-0.5" />
                        <span>
                          <span className="block">Volunteer planning</span>
                          <span className="block text-xs text-muted-foreground">
                            Review staffing and assign volunteers
                          </span>
                        </span>
                      </DropdownMenuItem>
                    )}
                  </DropdownMenuGroup>
                )}
                {canManageTerms && (
                  <>
                    {(canCreateClass || canPlan) && <DropdownMenuSeparator />}
                    <DropdownMenuGroup>
                      <DropdownMenuLabel>Term settings</DropdownMenuLabel>
                      <DropdownMenuItem
                        className="items-start gap-3 p-2"
                        onSelect={() => {
                          if (!termId) return;
                          void NiceModal.show(TermFormDialog, {
                            editingId: termId,
                            onCreated: onSelectTerm,
                          });
                        }}
                      >
                        <Edit className="mt-0.5" />
                        <span>
                          <span className="block">Edit Term</span>
                          <span className="block text-xs text-muted-foreground">
                            Dates, holidays and term settings
                          </span>
                        </span>
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        className="gap-3 p-2"
                        onSelect={() => {
                          void NiceModal.show(TermFormDialog, {
                            editingId: null,
                            onCreated: onSelectTerm,
                          });
                        }}
                      >
                        <Plus />
                        New Term
                      </DropdownMenuItem>
                    </DropdownMenuGroup>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      )}
    </PageLayoutHeaderContent>
  );
}
