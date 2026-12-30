"use client";

import { SimpleTooltip } from "@/components/ui/tooltip";

import { WithPermission } from "@/components/utils/with-permission";

import { TermFormDialog } from "@/components/classes/list/content/term-form/term-form-dialog";
import { Button } from "@/components/ui/button";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDateRange } from "@/lib/date-format";
import { Temporal } from "@/lib/temporal";
import { cn } from "@/lib/utils";
import NiceModal from "@ebay/nice-modal-react";
import { Check, ChevronDown, SquarePen, Plus } from "lucide-react";
import { useClassesPage } from "../classes-page-context";

export function TermSelect({
  disableIfSingle,
  className,
}: {
  disableIfSingle?: boolean;
  className?: string;
}) {
  const { terms, selectedTermId, setSelectedTermId, setSelectedClassId } =
    useClassesPage();

  // Show loading skeleton until a term is selected
  if (!selectedTermId) {
    return <Skeleton className={cn("h-10 w-60", className)} />;
  }

  const isDisabled = disableIfSingle && terms.length <= 1;
  const selectedTerm = terms.find((t) => t.id === selectedTermId);

  return (
    <DropdownMenu>
      <SimpleTooltip
        content={
          selectedTerm
            ? formatDateRange(
                Temporal.PlainDate.from(selectedTerm.startDate),
                Temporal.PlainDate.from(selectedTerm.endDate),
              )
            : "Select a term"
        }
        side="bottom"
        sideOffset={6}
      >
        <span className={cn("inline-flex", className)}>
          <DropdownMenuTrigger
            disabled={isDisabled}
            render={
              <Button
                variant="outline"
                className="min-w-45 max-w-80 shrink justify-between"
              />
            }
          >
            <span className="truncate text-left">
              {selectedTerm?.name ?? "Select term"}
            </span>
            <ChevronDown />
          </DropdownMenuTrigger>
        </span>
      </SimpleTooltip>
      <DropdownMenuContent align="end" className="w-80">
        {terms.map((t) => {
          const isSelected = t.id === selectedTermId;
          return (
            <div key={t.id} className="flex gap-0.5 items-center-safe">
              <SimpleTooltip
                content={formatDateRange(
                  Temporal.PlainDate.from(t.startDate),
                  Temporal.PlainDate.from(t.endDate),
                )}
                side="left"
                sideOffset={6}
              >
                <DropdownMenuItem
                  className="min-w-0 flex-1"
                  onSelect={() => setSelectedTermId(t.id)}
                >
                  <span className="truncate flex-1">{t.name}</span>
                  {isSelected && (
                    <WithPermission
                      permissions={{ permission: { terms: ["create"] } }}
                      fallback={<Check />}
                    >
                      <span className="size-2.5 rounded-full bg-primary shrink-0" />
                    </WithPermission>
                  )}
                </DropdownMenuItem>
              </SimpleTooltip>
              <WithPermission
                permissions={{ permission: { terms: ["create"] } }}
              >
                <SimpleTooltip content={"Edit Term"}>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    className="shrink-0"
                    aria-label={`Edit ${t.name}`}
                    onClick={() => {
                      void NiceModal.show(TermFormDialog, {
                        editingId: t.id,
                        onCreated: setSelectedTermId,
                        onDeleted: isSelected
                          ? () => setSelectedClassId(null)
                          : undefined,
                      });
                    }}
                  >
                    <SquarePen />
                  </Button>
                </SimpleTooltip>
              </WithPermission>
            </div>
          );
        })}
        <WithPermission permissions={{ permission: { terms: ["create"] } }}>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onSelect={() =>
              NiceModal.show(TermFormDialog, {
                editingId: null,
                onCreated: setSelectedTermId,
              })
            }
          >
            <Plus />
            <span>New Term</span>
          </DropdownMenuItem>
        </WithPermission>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
