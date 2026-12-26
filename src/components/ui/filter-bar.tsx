"use client";

import type * as React from "react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { formatShortDate } from "@/lib/date-format";
import type { Temporal } from "@/lib/temporal";
import {
  isoDateToJSDate,
  jsDateToIsoDate,
  jsDateToPlainDate,
} from "@/lib/temporal-conversions";
import { createParser, useQueryState } from "nuqs";
import {
  CalendarIcon,
  Check,
  ChevronDown,
  ListFilter,
  Plus,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import { Calendar } from "@/components/ui/calendar";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  InfiniteCommandList,
} from "@/components/ui/command";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ListErrorState } from "@/components/ui/list-state";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import type { InfiniteQueryLike } from "@/components/ui/searchable-select";
import { Spinner } from "@/components/ui/spinner";
import { SimpleTooltip } from "@/components/ui/tooltip";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { cn } from "@/lib/utils";

export type FilterOption = { label: string; value: string };
/** Calendar days such as "2026-09-05", local to whoever reads the filter. */
export type DateRangeValue = { from?: string; to?: string };
export type FilterBarValue = FilterOption[] | DateRangeValue;
export type FilterBarValues = Record<string, FilterBarValue>;

export type FilterBarAsyncOptionsQuery = (
  search: string,
  enabled: boolean,
) => InfiniteQueryLike<FilterOption> & {
  isLoading?: boolean;
  isError?: boolean;
  isFetchNextPageError?: boolean;
  isFetching?: boolean;
  refetch?: () => Promise<unknown> | void;
};

function isFilterValueActive(val: FilterBarValue | undefined): boolean {
  if (Array.isArray(val)) return val.length > 0;
  if (val && typeof val === "object")
    return Boolean(val.from) || Boolean(val.to);
  return false;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function mergeKeyOrder(base: readonly string[], extras: readonly string[]) {
  const next = [...base];
  for (const key of extras) {
    if (!next.includes(key)) next.push(key);
  }
  return next;
}

function parseValidDate(raw: string | undefined): Date | undefined {
  if (!raw) return undefined;
  // A bare date is UTC to the Date constructor, but the picker's days are local.
  const date = new Date(raw.length === 10 ? `${raw}T00:00` : raw);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

function getHiddenFilters(
  registry: Map<string, FilterRegistration>,
  visibleChips: Set<string>,
) {
  return Array.from(registry.entries()).filter(
    ([key]) => !visibleChips.has(key),
  );
}

type FilterRegistration = {
  label: string;
  icon?: React.ComponentType<{ className?: string }>;
};

type FilterBarContextValue = {
  values: FilterBarValues;
  setValue: (key: string, value: FilterBarValue | undefined) => void;
  clearAll: () => void;
  registry: Map<string, FilterRegistration>;
  register: (key: string, meta: FilterRegistration) => void;
  unregister: (key: string) => void;
  visibleChips: Set<string>;
  chipOrder: string[];
  showChip: (key: string) => void;
  hideChip: (key: string) => void;
  openKey: string | null;
  setOpenKey: (key: string | null) => void;
  expanded: boolean;
  toggleExpanded: () => void;
  activeFilterCount: number;
};

export function parseFilterBarValues(raw: string): FilterBarValues | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(decodeURIComponent(raw));
  } catch {
    return null;
  }
  if (!isRecord(parsed)) return null;

  const sanitized: FilterBarValues = {};
  for (const [key, value] of Object.entries(parsed)) {
    if (Array.isArray(value)) {
      const validOptions = value.filter(
        (item): item is FilterOption =>
          isRecord(item) &&
          typeof item.label === "string" &&
          typeof item.value === "string",
      );
      if (validOptions.length > 0) sanitized[key] = validOptions;
    } else if (isRecord(value)) {
      const from = typeof value.from === "string" ? value.from : undefined;
      const to = typeof value.to === "string" ? value.to : undefined;
      if (from !== undefined || to !== undefined) {
        sanitized[key] = {
          ...(from !== undefined ? { from } : {}),
          ...(to !== undefined ? { to } : {}),
        };
      }
    }
  }
  return sanitized;
}

const filterBarParser = createParser<FilterBarValues>({
  parse: parseFilterBarValues,
  serialize: (value) => encodeURIComponent(JSON.stringify(value)),
  eq: (a, b) => JSON.stringify(a) === JSON.stringify(b),
}).withDefault({});

const FilterBarContext = createContext<FilterBarContextValue | null>(null);
const FilterBarSlotContext = createContext<Record<
  string,
  HTMLDivElement
> | null>(null);

function useFilterBarContext() {
  const ctx = useContext(FilterBarContext);
  if (!ctx) {
    throw new Error("FilterBar sub-components must be used within <FilterBar>");
  }
  return ctx;
}

export function useFilterBarValues(queryKey: string): FilterBarValues {
  const [values] = useQueryState(queryKey, filterBarParser);
  return values;
}

function useFilterChip(filterKey: string, meta: FilterRegistration) {
  const ctx = useFilterBarContext();
  const { register, unregister, visibleChips, openKey, setOpenKey } = ctx;
  const { label, icon } = meta;

  useEffect(() => {
    register(filterKey, { label, icon });
    return () => unregister(filterKey);
  }, [filterKey, label, icon, register, unregister]);

  const isVisible = visibleChips.has(filterKey);
  const isOpen = openKey === filterKey;

  useEffect(() => {
    if (!isVisible && isOpen) setOpenKey(null);
  }, [isVisible, isOpen, setOpenKey]);

  return { ...ctx, isVisible, isOpen };
}

function FilterBar({
  queryKey,
  children,
  className,
}: {
  queryKey: string;
  children: React.ReactNode;
  className?: string;
}) {
  const [values, setValues] = useQueryState(queryKey, filterBarParser);

  const [registry, setRegistry] = useState<Map<string, FilterRegistration>>(
    () => new Map(),
  );
  const [manualChipOrder, setManualChipOrder] = useState<string[]>([]);
  const [openKey, setOpenKey] = useState<string | null>(null);
  // null follows whether active URL filters exist (auto-open on reload);
  // explicit clicks on FilterBarTrigger / showChip / clearAll take over.
  const [expandedOverride, setExpandedOverride] = useState<boolean | null>(
    null,
  );

  const register = useCallback((key: string, meta: FilterRegistration) => {
    setRegistry((prev) => {
      const existing = prev.get(key);
      if (existing?.label === meta.label && existing?.icon === meta.icon) {
        return prev;
      }
      const next = new Map(prev);
      next.set(key, meta);
      return next;
    });
  }, []);

  const unregister = useCallback((key: string) => {
    setRegistry((prev) => {
      if (!prev.has(key)) return prev;
      const next = new Map(prev);
      next.delete(key);
      return next;
    });
  }, []);

  const activeValueKeyList = useMemo(
    () =>
      Object.entries(values)
        .filter(([key, val]) => registry.has(key) && isFilterValueActive(val))
        .map(([key]) => key),
    [values, registry],
  );

  const chipOrder = useMemo(
    () =>
      mergeKeyOrder(manualChipOrder, activeValueKeyList).filter((key) =>
        registry.has(key),
      ),
    [manualChipOrder, activeValueKeyList, registry],
  );

  const updateUrlValue = useCallback(
    (key: string, value: FilterBarValue | undefined) => {
      void setValues((prev) => {
        const updated: FilterBarValues = { ...prev };
        if (value === undefined) {
          delete updated[key];
        } else {
          updated[key] = value;
        }

        // Preserve canonical chipOrder in serialized URL keys so reloads keep
        // chip insertion order even when values are selected out of order.
        const orderedKeys = mergeKeyOrder(
          chipOrder,
          Object.keys(updated),
        ).filter((k) => k in updated);

        if (orderedKeys.length === 0) return null;

        const ordered: FilterBarValues = {};
        for (const k of orderedKeys) {
          ordered[k] = updated[k]!;
        }
        return ordered;
      });
    },
    [setValues, chipOrder],
  );

  const setValue = useCallback(
    (key: string, value: FilterBarValue | undefined) => {
      if (value === undefined && chipOrder.includes(key)) {
        // Keep the chip mounted and bar expanded when unchecking the last option
        // inside an open menu (including URL-restored chips not yet in manualChipOrder).
        setManualChipOrder((prev) => mergeKeyOrder(prev, chipOrder));
        setExpandedOverride(true);
      }
      updateUrlValue(key, value);
    },
    [chipOrder, updateUrlValue],
  );

  const visibleChips = useMemo(() => new Set(chipOrder), [chipOrder]);

  const clearAll = useCallback(() => {
    void setValues(null);
    setManualChipOrder([]);
    setOpenKey(null);
    setExpandedOverride(null);
  }, [setValues]);

  const showChip = useCallback(
    (key: string) => {
      setManualChipOrder((prev) =>
        mergeKeyOrder(prev, [...activeValueKeyList, key]),
      );
      setOpenKey(key);
      setExpandedOverride(true);
    },
    [activeValueKeyList],
  );

  const hideChip = useCallback(
    (key: string) => {
      setManualChipOrder((prev) => prev.filter((k) => k !== key));
      setOpenKey((current) => (current === key ? null : current));
      updateUrlValue(key, undefined);
    },
    [updateUrlValue],
  );

  const activeFilterCount = activeValueKeyList.length;
  const expanded = expandedOverride ?? activeFilterCount > 0;

  const toggleExpanded = useCallback(() => {
    setExpandedOverride((prev) => !(prev ?? activeFilterCount > 0));
  }, [activeFilterCount]);

  const contextValue = useMemo<FilterBarContextValue>(
    () => ({
      values,
      setValue,
      clearAll,
      registry,
      register,
      unregister,
      visibleChips,
      chipOrder,
      showChip,
      hideChip,
      openKey,
      setOpenKey,
      expanded,
      toggleExpanded,
      activeFilterCount,
    }),
    [
      values,
      setValue,
      clearAll,
      registry,
      register,
      unregister,
      visibleChips,
      chipOrder,
      showChip,
      hideChip,
      openKey,
      setOpenKey,
      expanded,
      toggleExpanded,
      activeFilterCount,
    ],
  );

  return (
    <FilterBarContext.Provider value={contextValue}>
      <div
        data-slot="filter-bar"
        className={cn("flex flex-col gap-3", className)}
      >
        {children}
      </div>
    </FilterBarContext.Provider>
  );
}

function FilterBarRow({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      data-slot="filter-bar-row"
      className={cn("flex items-center flex-wrap gap-2", className)}
    >
      {children}
    </div>
  );
}

function FilterBarHiddenMenu({
  hiddenFilters,
  onSelect,
  trigger,
}: {
  hiddenFilters: [string, FilterRegistration][];
  onSelect: (key: string) => void;
  trigger: React.ReactNode;
}) {
  return (
    <DropdownMenu>
      {trigger}
      <DropdownMenuContent className="w-52" align="start" finalFocus={false}>
        {hiddenFilters.map(([key, meta]) => {
          const Icon = meta.icon;
          return (
            <DropdownMenuItem key={key} onSelect={() => onSelect(key)}>
              {Icon && <Icon />}
              {meta.label}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function FilterChipShell({
  filterKey,
  label,
  className,
  children,
}: {
  filterKey: string;
  label: string;
  className?: string;
  children: React.ReactNode;
}) {
  const { hideChip } = useFilterBarContext();
  const slotNodes = useContext(FilterBarSlotContext);

  const chip = (
    <ButtonGroup className={cn("min-w-0 max-w-full", className)}>
      {children}
      <Button
        variant="outline"
        size="icon-sm"
        aria-label={`Remove ${label} filter`}
        onClick={() => hideChip(filterKey)}
      >
        <X />
      </Button>
    </ButtonGroup>
  );

  if (!slotNodes) return chip;
  const slotNode = slotNodes[filterKey];
  if (!slotNode) return null;
  return createPortal(chip, slotNode);
}

function FilterBarTrigger({ className }: { className?: string }) {
  const {
    activeFilterCount,
    registry,
    visibleChips,
    showChip,
    toggleExpanded,
    expanded,
  } = useFilterBarContext();

  const hiddenFilters = getHiddenFilters(registry, visibleChips);

  if (activeFilterCount > 0 || hiddenFilters.length === 0) {
    return (
      <Button
        variant="outline"
        size="sm"
        className={cn("gap-1.5", className)}
        aria-expanded={expanded}
        onClick={toggleExpanded}
      >
        <ListFilter />
        Filter
        {activeFilterCount > 0 && (
          <Badge variant="filter" color="emphasis">
            {activeFilterCount}
          </Badge>
        )}
      </Button>
    );
  }

  return (
    <FilterBarHiddenMenu
      hiddenFilters={hiddenFilters}
      onSelect={showChip}
      trigger={
        <DropdownMenuTrigger
          render={
            <Button
              variant="outline"
              size="sm"
              className={cn("gap-1.5", className)}
            />
          }
        >
          <ListFilter />
          Filter
        </DropdownMenuTrigger>
      }
    />
  );
}

function FilterChipSlot({
  slotKey,
  onSlotChange,
}: {
  slotKey: string;
  onSlotChange: (key: string, node: HTMLDivElement | null) => void;
}) {
  const ref = useCallback(
    (node: HTMLDivElement | null) => {
      onSlotChange(slotKey, node);
    },
    [slotKey, onSlotChange],
  );

  return (
    <div ref={ref} className="inline-flex min-w-0 max-w-full empty:hidden" />
  );
}

function FilterBarContent({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const { expanded, visibleChips, chipOrder } = useFilterBarContext();
  const isVisible = expanded && visibleChips.size > 0;
  const [slotNodes, setSlotNodes] = useState<Record<string, HTMLDivElement>>(
    {},
  );

  const registerSlot = useCallback(
    (key: string, node: HTMLDivElement | null) => {
      setSlotNodes((prev) => {
        if (node) {
          if (prev[key] === node) return prev;
          return { ...prev, [key]: node };
        }
        if (!(key in prev)) return prev;
        const { [key]: _, ...rest } = prev;
        return rest;
      });
    },
    [],
  );

  return (
    <FilterBarSlotContext.Provider value={slotNodes}>
      <div
        data-slot="filter-bar-content"
        className={cn(
          "flex items-center gap-2 flex-wrap rounded-lg bg-muted p-1.5",
          !isVisible && "hidden",
          className,
        )}
      >
        {chipOrder.map((key) => (
          <FilterChipSlot key={key} slotKey={key} onSlotChange={registerSlot} />
        ))}
        {children}
      </div>
    </FilterBarSlotContext.Provider>
  );
}

function FilterBarOptionItems({
  options,
  selectedValues,
  emptyMessage,
  onSelect,
}: {
  options: readonly FilterOption[];
  selectedValues: Set<string>;
  emptyMessage: string;
  onSelect: (option: FilterOption) => void;
}) {
  return (
    <>
      <CommandEmpty>{emptyMessage}</CommandEmpty>
      <CommandGroup>
        {options.map((option) => (
          <CommandItem
            key={option.value}
            value={option.value}
            onSelect={() => onSelect(option)}
          >
            <Check
              className={cn(
                "size-4",
                selectedValues.has(option.value) ? "opacity-100" : "opacity-0",
              )}
            />
            {option.label}
          </CommandItem>
        ))}
      </CommandGroup>
    </>
  );
}

function FilterBarAsyncOptionsList({
  useOptionsQuery,
  search,
  enabled,
  selectedOptions,
  selectedValues,
  emptyMessage,
  onSelect,
}: {
  useOptionsQuery: FilterBarAsyncOptionsQuery;
  search: string;
  enabled: boolean;
  selectedOptions: FilterOption[];
  selectedValues: Set<string>;
  emptyMessage: string;
  onSelect: (option: FilterOption) => void;
}) {
  const [debouncedSearch] = useDebouncedValue(search, 250);
  const query = useOptionsQuery(debouncedSearch, enabled);

  const fetchedOptions = (query.data?.pages ?? []).flatMap((page) => page.data);
  const optionMap = new Map<string, FilterOption>();
  if (!debouncedSearch.trim()) {
    for (const selected of selectedOptions) {
      optionMap.set(selected.value, selected);
    }
  }
  for (const option of fetchedOptions) {
    optionMap.set(option.value, option);
  }

  const options = Array.from(optionMap.values());
  const handleRetry = () => {
    if (query.isFetchNextPageError) {
      void query.fetchNextPage();
    } else {
      void query.refetch?.();
    }
  };

  return (
    <InfiniteCommandList query={query}>
      {query.isLoading ||
      (query.isError && query.isFetching && options.length === 0) ? (
        <div className="flex items-center justify-center py-6">
          <Spinner />
        </div>
      ) : query.isError && options.length === 0 ? (
        <ListErrorState onRetry={handleRetry} />
      ) : (
        <>
          <FilterBarOptionItems
            options={options}
            selectedValues={selectedValues}
            emptyMessage={emptyMessage}
            onSelect={onSelect}
          />
          {query.isError && (
            <div
              role="status"
              className="flex flex-col items-center gap-2 border-t px-3 py-2 text-center text-xs text-muted-foreground"
            >
              <span>Couldn’t load more results.</span>
              <Button variant="outline" size="sm" onClick={handleRetry}>
                Try again
              </Button>
            </div>
          )}
        </>
      )}
    </InfiniteCommandList>
  );
}

type FilterBarMultiSelectProps = {
  filterKey: string;
  label: string;
  icon?: React.ComponentType<{ className?: string }>;
  multiple?: boolean;
  searchable?: boolean;
  searchPlaceholder?: string;
  emptyMessage?: string;
  className?: string;
} & (
  | { options: readonly FilterOption[]; useOptionsQuery?: never }
  | { options?: never; useOptionsQuery: FilterBarAsyncOptionsQuery }
);

function FilterBarMultiSelect({
  filterKey,
  label,
  icon: Icon,
  options,
  useOptionsQuery,
  multiple = false,
  searchable = true,
  searchPlaceholder,
  emptyMessage,
  className,
}: FilterBarMultiSelectProps) {
  const { values, setValue, setOpenKey, isVisible, isOpen } = useFilterChip(
    filterKey,
    { label, icon: Icon },
  );
  const [search, setSearch] = useState("");

  if (!isVisible && search) setSearch("");
  if (!isVisible) return null;

  const rawValue = values[filterKey];
  const value = Array.isArray(rawValue) ? rawValue : [];
  const selectedValues = new Set(value.map((v) => v.value));

  const toggleOption = (option: FilterOption) => {
    if (selectedValues.has(option.value)) {
      const next = value.filter((v) => v.value !== option.value);
      setValue(filterKey, next.length > 0 ? next : undefined);
    } else if (multiple) {
      setValue(filterKey, [...value, option]);
    } else {
      setValue(filterKey, [option]);
    }
    if (!multiple) setOpenKey(null);
  };

  const resolvedEmptyMessage =
    emptyMessage ?? `No ${label.toLowerCase()} found.`;
  const filteredStaticOptions =
    options && search
      ? options.filter((o) =>
          o.label.toLowerCase().includes(search.toLowerCase()),
        )
      : (options ?? []);

  const isSearchable = searchable || Boolean(useOptionsQuery);
  const firstName = value[0]?.label;
  const extraCount = value.length - 1;

  const triggerContent = (
    <>
      {Icon && <Icon />}
      <span className="shrink-0">{label}</span>
      {firstName && (
        <Badge variant="filter" color="emphasis" className="min-w-0">
          <span className="truncate">{firstName}</span>
        </Badge>
      )}
      {extraCount > 0 && (
        <Badge variant="filter" color="emphasis" className="shrink-0">
          +{extraCount}
        </Badge>
      )}
      <ChevronDown className="opacity-50" />
    </>
  );

  // Use Base UI's DropdownMenu for non-searchable filters so arrow keys,
  // Enter/Space, Escape, and focus management work without a CommandInput.
  if (!isSearchable) {
    return (
      <FilterChipShell
        filterKey={filterKey}
        label={label}
        className={className}
      >
        <DropdownMenu
          open={isOpen}
          onOpenChange={(o) => setOpenKey(o ? filterKey : null)}
        >
          <DropdownMenuTrigger
            render={
              <Button
                variant="outline"
                size="sm"
                className="min-w-0 shrink gap-1.5"
              />
            }
          >
            {triggerContent}
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-55" align="start">
            {filteredStaticOptions.length === 0 ? (
              <div className="py-6 text-center text-sm text-muted-foreground">
                {resolvedEmptyMessage}
              </div>
            ) : (
              filteredStaticOptions.map((option) => (
                <DropdownMenuCheckboxItem
                  key={option.value}
                  checked={selectedValues.has(option.value)}
                  closeOnClick={!multiple}
                  onCheckedChange={() => toggleOption(option)}
                >
                  {option.label}
                </DropdownMenuCheckboxItem>
              ))
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </FilterChipShell>
    );
  }

  return (
    <FilterChipShell filterKey={filterKey} label={label} className={className}>
      <Popover
        open={isOpen}
        onOpenChange={(o) => {
          setOpenKey(o ? filterKey : null);
          if (!o) setSearch("");
        }}
      >
        <PopoverTrigger
          render={
            <Button
              variant="outline"
              size="sm"
              className="min-w-0 shrink gap-1.5"
            />
          }
        >
          {triggerContent}
        </PopoverTrigger>
        <PopoverContent
          padding="none"
          className={useOptionsQuery ? "w-60" : "w-55"}
          align="start"
        >
          <Command shouldFilter={false}>
            <CommandInput
              placeholder={
                searchPlaceholder ?? `Search ${label.toLowerCase()}...`
              }
              value={search}
              onValueChange={setSearch}
            />
            {useOptionsQuery ? (
              <FilterBarAsyncOptionsList
                useOptionsQuery={useOptionsQuery}
                search={search}
                enabled={isOpen}
                selectedOptions={value}
                selectedValues={selectedValues}
                emptyMessage={resolvedEmptyMessage}
                onSelect={toggleOption}
              />
            ) : (
              <CommandList>
                <FilterBarOptionItems
                  options={filteredStaticOptions}
                  selectedValues={selectedValues}
                  emptyMessage={resolvedEmptyMessage}
                  onSelect={toggleOption}
                />
              </CommandList>
            )}
          </Command>
        </PopoverContent>
      </Popover>
    </FilterChipShell>
  );
}

const formatDay = (date: Date) => formatShortDate(jsDateToPlainDate(date));

function FilterBarDateRange({
  filterKey,
  label,
  icon: Icon = CalendarIcon,
  today,
  className,
}: {
  filterKey: string;
  label: string;
  icon?: React.ComponentType<{ className?: string }>;
  /** The day to mark as today, if it isn't the browser's. */
  today?: Temporal.PlainDate;
  className?: string;
}) {
  const { values, setValue, setOpenKey, isVisible, isOpen } = useFilterChip(
    filterKey,
    { label, icon: Icon },
  );

  if (!isVisible) return null;

  const rawValue = values[filterKey];
  const value: DateRangeValue =
    rawValue && !Array.isArray(rawValue) ? rawValue : {};
  const fromDate = parseValidDate(value.from);
  const toDate = parseValidDate(value.to);
  const dateLabel =
    fromDate && toDate
      ? `${formatDay(fromDate)} – ${formatDay(toDate)}`
      : fromDate
        ? formatDay(fromDate)
        : null;

  const handleDayClick = (day: Date) => {
    if (fromDate && !toDate) {
      setValue(filterKey, {
        from: jsDateToIsoDate(fromDate),
        to: jsDateToIsoDate(day),
      });
    } else {
      setValue(filterKey, { from: jsDateToIsoDate(day) });
    }
  };

  return (
    <FilterChipShell filterKey={filterKey} label={label} className={className}>
      <Popover
        open={isOpen}
        onOpenChange={(o) => setOpenKey(o ? filterKey : null)}
      >
        <PopoverTrigger
          render={
            <Button
              variant="outline"
              size="sm"
              className="min-w-0 shrink gap-1.5"
            />
          }
        >
          <Icon />
          <span className="shrink-0">{label}</span>
          {dateLabel && (
            <Badge variant="filter" color="emphasis" className="min-w-0">
              <span className="truncate">{dateLabel}</span>
            </Badge>
          )}
          <ChevronDown className="opacity-50" />
        </PopoverTrigger>
        <PopoverContent
          padding="none"
          className="w-auto overflow-hidden"
          align="start"
        >
          <Calendar
            mode="range"
            today={today && isoDateToJSDate(today.toString())}
            selected={
              fromDate || toDate ? { from: fromDate, to: toDate } : undefined
            }
            onDayClick={handleDayClick}
            numberOfMonths={1}
            autoFocus
            captionLayout="dropdown"
            startMonth={new Date(new Date().getFullYear() - 5, 11, 31)}
            endMonth={new Date(new Date().getFullYear() + 5, 11, 31)}
          />
        </PopoverContent>
      </Popover>
    </FilterChipShell>
  );
}

function FilterBarAdd({ className }: { className?: string }) {
  const { registry, visibleChips, showChip } = useFilterBarContext();

  const hiddenFilters = getHiddenFilters(registry, visibleChips);

  if (hiddenFilters.length === 0) return null;

  return (
    <FilterBarHiddenMenu
      hiddenFilters={hiddenFilters}
      onSelect={showChip}
      trigger={
        <SimpleTooltip content="Add Filter">
          <DropdownMenuTrigger
            render={
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Add filter"
                className={cn(
                  "not-data-disabled:hover:bg-emphasis dark:not-data-disabled:hover:bg-emphasis data-popup-open:bg-emphasis",
                  className,
                )}
              />
            }
          >
            <Plus />
          </DropdownMenuTrigger>
        </SimpleTooltip>
      }
    />
  );
}

function FilterBarClear({ className }: { className?: string }) {
  const { clearAll, visibleChips } = useFilterBarContext();

  if (visibleChips.size === 0) return null;

  return (
    <SimpleTooltip content="Clear Filters">
      <Button
        variant="ghost-muted"
        size="sm"
        onClick={clearAll}
        className={cn(
          "ml-auto not-data-disabled:hover:bg-emphasis dark:not-data-disabled:hover:bg-emphasis",
          className,
        )}
      >
        <X />
        Clear
      </Button>
    </SimpleTooltip>
  );
}

export {
  FilterBar,
  FilterBarRow,
  FilterBarTrigger,
  FilterBarContent,
  FilterBarMultiSelect,
  FilterBarDateRange,
  FilterBarAdd,
  FilterBarClear,
};
