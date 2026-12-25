"use client";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { SimpleTooltip } from "@/components/ui/tooltip";
import { Copy } from "lucide-react";
import { useId, useState } from "react";
import { WEEK_DAYS } from "./week-days";

/** Sized like a dropdown menu's label and items, but with real checkboxes and
 * a button, since copying is a form action rather than a menu pick. */
export function CopyDayPopover({
  day,
  dayName,
  disabled,
  onCopy,
}: {
  day: number;
  dayName: string;
  disabled: boolean;
  onCopy: (days: number[]) => void;
}) {
  const labelId = useId();
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<number[]>([]);
  const others = WEEK_DAYS.filter((other) => other.day !== day);
  const count = selected.length;

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setSelected([]);
      }}
    >
      {/* Matches the add button beside it. The span keeps the tooltip on the
          trigger while the popover owns its open state. */}
      <SimpleTooltip content="Copy to other days">
        <span className="inline-flex">
          <PopoverTrigger
            disabled={disabled}
            render={
              <Button
                variant="outline"
                size="icon"
                aria-label={`Copy ${dayName} hours to other days`}
              />
            }
          >
            <Copy />
          </PopoverTrigger>
        </span>
      </SimpleTooltip>
      {/* The heading names the popup, so screen readers announce what it
          copies. It's styled like a menu label, not a PopoverTitle. */}
      <PopoverContent
        padding="none"
        align="end"
        className="w-48"
        aria-labelledby={labelId}
      >
        <div className="p-1">
          <div
            id={labelId}
            className="px-1.5 py-1 text-xs font-medium text-muted-foreground"
          >
            Copy {dayName} hours to
          </div>
          {others.map((other) => (
            <label
              key={other.day}
              className="flex items-center gap-2 rounded-md px-1.5 py-1.5 text-sm select-none hover:bg-accent hover:text-accent-foreground"
            >
              <Checkbox
                checked={selected.includes(other.day)}
                onCheckedChange={(checked) =>
                  setSelected((current) =>
                    checked
                      ? [...current, other.day]
                      : current.filter((value) => value !== other.day),
                  )
                }
              />
              {other.name}
            </label>
          ))}
        </div>
        <div className="p-1">
          <Button
            size="sm"
            className="w-full"
            disabled={count === 0}
            onClick={() => {
              onCopy(selected);
              setOpen(false);
            }}
          >
            <Copy />
            {count === 0
              ? "Copy"
              : `Copy to ${count} ${count === 1 ? "day" : "days"}`}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
