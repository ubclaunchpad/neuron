"use client";

import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Temporal } from "@/lib/temporal";
import {
  fixedOffsetTimeZone,
  isSameTimeZone,
  parseUtcOffset,
  timeZoneCity,
} from "@/lib/time-zone";
import { defaultFilter } from "cmdk";
import { CheckIcon, ChevronDownIcon } from "lucide-react";
import { useState } from "react";

type TimeZoneOption = {
  timeZone: string;
  city: string;
  /** The offset today, e.g. "-07:00". It can differ later in the year. */
  offset: string;
  keywords: string[];
};

/** Large nearby cities without a zone of their own, findable by name. */
const OTHER_CITIES: Record<string, string[]> = {
  "America/Chicago": ["Dallas", "Houston"],
  "America/Edmonton": ["Calgary"],
  "America/Halifax": ["Charlottetown", "Fredericton"],
  "America/Los_Angeles": ["Las Vegas", "Portland", "San Francisco", "Seattle"],
  "America/New_York": ["Boston", "Washington"],
  "America/Regina": ["Saskatoon"],
  "America/Toronto": ["Montreal", "Ottawa", "Quebec City"],
  "America/Vancouver": ["Kelowna", "Victoria"],
};

export function listTimeZones(): TimeZoneOption[] {
  const now = Temporal.Now.instant();
  const offsetOf = (timeZone: string) =>
    now.toZonedDateTimeISO(timeZone).offset;
  // Not every browser lists UTC, though any can be set to it.
  const cities = [...new Set([...Intl.supportedValuesOf("timeZone"), "UTC"])];
  const cityOffsets = new Set(cities.map(offsetOf));
  // Nobody lives at UTC−12, so an offset without a city is its own option.
  const fixed = Array.from({ length: 27 }, (_, i) =>
    fixedOffsetTimeZone(i - 12),
  ).filter((timeZone) => !cityOffsets.has(offsetOf(timeZone)));

  return [...cities, ...fixed]
    .map((timeZone) => {
      // Lets people search for "Eastern Time" as well as the city.
      const name = new Intl.DateTimeFormat("en", {
        timeZone,
        timeZoneName: "longGeneric",
      })
        .formatToParts(now.epochMilliseconds)
        .find((part) => part.type === "timeZoneName")?.value;
      const city = timeZoneCity(timeZone);
      const offset = offsetOf(timeZone);
      return {
        timeZone,
        city,
        offset,
        keywords: [
          city,
          name ?? "",
          `UTC${offset}`,
          ...(OTHER_CITIES[timeZone] ?? []),
        ],
      };
    })
    .sort((a, b) => a.city.localeCompare(b.city));
}

/** An offset such as "UTC+9" finds the cities there today, not near spellings. */
export function filterTimeZones(
  value: string,
  search: string,
  keywords?: string[],
) {
  const offset = parseUtcOffset(search);
  if (offset === null) return defaultFilter(value, search, keywords);
  if (!keywords?.includes(`UTC${offset}`)) return 0;
  // UTC itself comes before the cities that share its offset.
  return keywords.includes("UTC") ? 1 : 0.9;
}

function SelectedMark() {
  return (
    <>
      <CheckIcon aria-hidden />
      <span className="sr-only">Selected</span>
    </>
  );
}

type TimeZoneComboboxProps = {
  id: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean;
  pending?: boolean;
  disabled?: boolean;
  onBlur?: () => void;
} & (
  | {
      /** `null` follows `automatic`, the browser's zone. */
      value: string | null;
      onValueChange: (timeZone: string | null) => void;
      automatic: string;
    }
  | {
      value: string;
      onValueChange: (timeZone: string) => void;
      automatic?: undefined;
    }
);

/** Every zone this browser knows, searchable by city, zone name or UTC offset. */
export function TimeZoneCombobox({
  id,
  value,
  onValueChange,
  automatic,
  pending,
  disabled,
  onBlur,
  "aria-describedby": describedBy,
  "aria-invalid": invalid,
}: TimeZoneComboboxProps) {
  const [open, setOpen] = useState(false);
  // Formatting ~400 zones takes a moment, so wait until someone looks.
  const [options, setOptions] = useState<TimeZoneOption[]>([]);
  const automaticLabel =
    automatic !== undefined && `Automatic (${timeZoneCity(automatic)})`;

  const selected = value
    ? options.find((option) => isSameTimeZone(option.timeZone, value))?.timeZone
    : "automatic";

  const select = (timeZone: string | null) => {
    setOpen(false);
    onBlur?.();
    if ((timeZone ?? "automatic") === selected) return;
    if (automatic !== undefined) onValueChange(timeZone);
    else if (timeZone) onValueChange(timeZone);
  };

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) setOptions(listTimeZones());
        if (!next) onBlur?.();
        setOpen(next);
      }}
    >
      <PopoverTrigger
        render={
          <Button
            id={id}
            type="button"
            variant="outline"
            role="combobox"
            aria-expanded={open}
            aria-describedby={describedBy}
            aria-invalid={invalid}
            pending={pending}
            disabled={disabled}
            className="w-full justify-between"
          />
        }
      >
        <span className="truncate">
          {value ? timeZoneCity(value) : automaticLabel}
        </span>
        <ChevronDownIcon className="opacity-50" />
      </PopoverTrigger>
      <PopoverContent padding="none" align="start">
        <Command filter={filterTimeZones} defaultValue={selected}>
          <CommandInput
            aria-label="Search time zones"
            placeholder="City, zone or UTC offset"
          />
          <CommandList>
            <CommandEmpty>No time zones found.</CommandEmpty>
            <CommandGroup>
              {automatic !== undefined && (
                <CommandItem
                  value="automatic"
                  keywords={["browser", automatic, timeZoneCity(automatic)]}
                  onSelect={() => select(null)}
                >
                  <span className="flex-1 truncate">{automaticLabel}</span>
                  {!value && <SelectedMark />}
                </CommandItem>
              )}
              {options.map(({ timeZone, city, offset, keywords }) => (
                <CommandItem
                  key={timeZone}
                  value={timeZone}
                  keywords={keywords}
                  onSelect={() => select(timeZone)}
                >
                  <span className="flex-1 truncate">{city}</span>
                  {timeZone === selected && <SelectedMark />}
                  <span className="text-xs text-muted-foreground tabular-nums">
                    UTC{offset.replace("-", "−")}
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
