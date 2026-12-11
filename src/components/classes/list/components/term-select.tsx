"use client";

import { clientApi } from "@/trpc/client";

import { Button } from "@/components/primitives/button";
import { Tooltip } from "@/components/primitives/tooltip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDateRange } from "@/lib/date-format";
import { Temporal } from "@/lib/temporal";
import { cn } from "@/lib/utils";
import { Check, ChevronDown } from "lucide-react";
import { useEffect } from "react";

export function TermSelect({
  selectedTermId,
  onSelectTerm,
  selectedTermName,
  className,
  triggerClassName,
}: {
  selectedTermId: string | null;
  onSelectTerm: (termId: string) => void;
  selectedTermName?: string;
  className?: string;
  triggerClassName?: string;
}) {
  const {
    data: terms,
    isPending: isLoadingTerms,
    isRefetching,
  } = clientApi.term.all.useQuery();

  // If the selected term no longer exists (e.g. deleted), fall back to the first term.
  // Only runs when selectedTermId is already set — initial selection is handled by class-list-view.
  useEffect(() => {
    const selectedTerm = terms?.find((t) => t.id === selectedTermId);
    if (selectedTermId && !selectedTerm && terms?.[0] && !isRefetching)
      onSelectTerm(terms[0].id);
  }, [terms, selectedTermId, onSelectTerm, isRefetching]);

  // Show loading skeleton while terms are loading
  if ((isLoadingTerms && !selectedTermName) || !selectedTermId) {
    return <Skeleton className={cn("h-10 w-60", className)} />;
  }

  // Don't render if no terms
  if (!isLoadingTerms && !terms?.length) {
    return null;
  }

  const isDisabled = isLoadingTerms || (terms?.length ?? 0) <= 1;
  const selectedTerm = terms?.find((t) => t.id === selectedTermId);

  return (
    <DropdownMenu>
      <Tooltip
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
          <DropdownMenuTrigger asChild disabled={isDisabled}>
            <Button
              variant="outline"
              endIcon=<ChevronDown className="ml-2" />
              aria-label={`Select term: ${selectedTerm?.name ?? selectedTermName ?? "Select term"}`}
              className={cn(
                "min-w-0 max-w-80 h-9 shrink justify-between gap-2",
                triggerClassName,
              )}
            >
              <span className="truncate text-left">
                {selectedTerm?.name ?? selectedTermName ?? "Select term"}
              </span>
            </Button>
          </DropdownMenuTrigger>
        </span>
      </Tooltip>
      <DropdownMenuContent align="end" className="w-80">
        {terms?.map((t) => {
          const isSelected = t.id === selectedTermId;
          return (
            <Tooltip
              key={t.id}
              content={formatDateRange(
                Temporal.PlainDate.from(t.startDate),
                Temporal.PlainDate.from(t.endDate),
              )}
              side="left"
              sideOffset={6}
            >
              <DropdownMenuItem
                className="min-w-0 flex-1"
                onSelect={() => onSelectTerm(t.id)}
                aria-current={isSelected ? "true" : undefined}
              >
                <span className="truncate flex-1">{t.name}</span>
                {isSelected && <Check />}
              </DropdownMenuItem>
            </Tooltip>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
