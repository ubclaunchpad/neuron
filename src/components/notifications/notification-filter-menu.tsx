"use client";

import { SimpleTooltip } from "@/components/ui/tooltip";

import { ListFilter } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { Filter } from "./utils";

const filterLabels: Record<Filter, string> = {
  all: "Unread & read",
  unread: "Unread",
  archived: "Archived",
};

interface NotificationFilterMenuProps {
  filter: Filter;
  onFilterChange: (filter: Filter) => void;
}

export function NotificationFilterMenu({
  filter,
  onFilterChange,
}: NotificationFilterMenuProps) {
  return (
    <DropdownMenu modal={false}>
      <SimpleTooltip content={"Filter"}>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost-muted"
              size="icon-sm"
              aria-label="Filter notifications"
            />
          }
        >
          <ListFilter />
        </DropdownMenuTrigger>
      </SimpleTooltip>
      <DropdownMenuContent align="end" className="w-48">
        <DropdownMenuRadioGroup
          value={filter}
          onValueChange={(value) => onFilterChange(value as Filter)}
        >
          <DropdownMenuLabel>Filter</DropdownMenuLabel>
          <DropdownMenuSeparator />
          {(["all", "unread", "archived"] as const).map((f) => (
            <DropdownMenuRadioItem key={f} value={f}>
              {filterLabels[f]}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
