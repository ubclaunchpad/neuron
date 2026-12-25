"use client";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SimpleTooltip } from "@/components/ui/tooltip";
import { formatDateRange } from "@/lib/date-format";
import { Temporal } from "@/lib/temporal";
import { cn } from "@/lib/utils";
import type { Term } from "@/models/term";
import { Check, ChevronDown } from "lucide-react";

function termDates(term: Term) {
  return formatDateRange(
    Temporal.PlainDate.from(term.startDate),
    Temporal.PlainDate.from(term.endDate),
  );
}

/** The classes page's term menu, without its term admin actions. */
export function TermPicker({
  terms,
  unansweredIds,
  selected,
  onSelect,
  disabled = false,
  className,
}: {
  terms: Term[];
  unansweredIds: Set<string>;
  selected: Term;
  onSelect: (termId: string) => void;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <DropdownMenu>
      <SimpleTooltip content={termDates(selected)} side="bottom" sideOffset={6}>
        <span className={cn("inline-flex max-w-full min-w-0", className)}>
          <DropdownMenuTrigger
            disabled={disabled || terms.length <= 1}
            render={
              <Button
                variant="outline"
                className="max-w-[min(--spacing(80),100%)] min-w-[min(--spacing(45),100%)] shrink justify-between"
              />
            }
          >
            <span className="truncate text-left">{selected.name}</span>
            <ChevronDown />
          </DropdownMenuTrigger>
        </span>
      </SimpleTooltip>
      <DropdownMenuContent
        align="end"
        className="w-80 max-w-(--available-width)"
      >
        {terms.map((term) => {
          const isSelected = term.id === selected.id;
          // The selected row shows its check instead of a dot.
          const needsAnswer = unansweredIds.has(term.id) && !isSelected;
          const item = (
            <SimpleTooltip content={termDates(term)} side="left" sideOffset={6}>
              <DropdownMenuItem
                className="min-w-0 flex-1"
                onSelect={() => onSelect(term.id)}
              >
                <span className="min-w-0 flex-1 truncate">{term.name}</span>
                {/* The dot beside the item isn't focusable in the menu, so
                    the item carries its meaning for screen readers. */}
                {needsAnswer && (
                  <span className="sr-only">, no availability yet</span>
                )}
                {/* w-5 centres the check 16px from the row's edge, the same
                    column as the dot buttons' centres. */}
                {isSelected && (
                  <span className="flex w-5 justify-center">
                    <Check aria-label="Selected" />
                  </span>
                )}
              </DropdownMenuItem>
            </SimpleTooltip>
          );
          if (!needsAnswer) return <div key={term.id}>{item}</div>;
          return (
            // Like the classes page's admin term menu: the dot is its own
            // target beside the item, so tapping it never selects the term.
            <div key={term.id} className="flex items-center gap-0.5">
              {item}
              <SimpleTooltip
                content="You haven't added availability for this term yet"
                align="end"
              >
                <span className="flex size-8 shrink-0 items-center justify-center">
                  <span
                    aria-hidden="true"
                    className="size-2 rounded-full bg-warning"
                  />
                </span>
              </SimpleTooltip>
            </div>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
