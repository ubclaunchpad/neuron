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
import { formatShortDate } from "@/lib/date-format";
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
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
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
export type DateRangeValue = { from?: string; to?: string };
export type FilterBarValue = FilterOption[] | DateRangeValue | boolean;
export type FilterBarValues = Record<string, FilterBarValue>;

export type FilterBarAsyncOptionsQuery = (
  search: string,
  enabled: boolean,
) => InfiniteQueryLike<FilterOption> & { isLoading?: boolean };

export function isFilterValueActive(val: FilterBarValue | undefined): boolean {
  if (Array.isArray(val)) return val.length > 0;
  if (typeof val === "boolean") return val;
  if (val && typeof val === "object")
    return Boolean(val.from) || Boolean(val.to);
  return false;
}

export function hasActiveFilterBarValues(values: FilterBarValues): boolean {
  return Object.values(values).some(isFilterValueActive);
}

const EMPTY_FILTER_VALUES: FilterBarValues = {};

type FilterRegistration = {
  label: string;
  icon?: React.ComponentType<{ className?: string }>;
  defaultValue?: FilterBarValue;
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

const filterBarParser = createParser<FilterBarValues>({
  parse: (query) => {
    try {
      return JSON.parse(decodeURIComponent(query)) as FilterBarValues;
    } catch {
      return null;
    }
  },
  serialize: (value) => encodeURIComponent(JSON.stringify(value)),
  eq: (a, b) => JSON.stringify(a) === JSON.stringify(b),
}).withDefault({});

const FilterBarContext = createContext<FilterBarContextValue | null>(null);

function useFilterBarContext() {
  const ctx = useContext(FilterBarContext);
  if (!ctx) {
    throw new Error("FilterBar sub-components must be used within <FilterBar>");
  }
  return ctx;
}

export function useFilterBarValues(queryKey: string): FilterBarValues {
  const [values] = useQueryState(queryKey, filterBarParser);
  return values ?? EMPTY_FILTER_VALUES;
}

function useFilterChip(filterKey: string, meta: FilterRegistration) {
  const ctx = useFilterBarContext();
  const { register, unregister, visibleChips, openKey, setOpenKey } = ctx;
  const { label, icon, defaultValue } = meta;

  useEffect(() => {
    register(filterKey, { label, icon, defaultValue });
    return () => unregister(filterKey);
  }, [filterKey, label, icon, defaultValue, register, unregister]);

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
  const currentValues = values ?? EMPTY_FILTER_VALUES;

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
      if (
        existing?.label === meta.label &&
        existing?.icon === meta.icon &&
        existing?.defaultValue === meta.defaultValue
      ) {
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

  const setValue = useCallback(
    (key: string, value: FilterBarValue | undefined) => {
      void setValues((prev) => {
        const current = prev ?? {};
        if (value === undefined) {
          const { [key]: _, ...rest } = current;
          return Object.keys(rest).length > 0 ? rest : null;
        }
        return { ...current, [key]: value };
      });
    },
    [setValues],
  );

  const activeValueKeyList = useMemo(
    () =>
      Object.entries(currentValues)
        .filter(([, val]) => isFilterValueActive(val))
        .map(([key]) => key),
    [currentValues],
  );

  const chipOrder = useMemo(() => {
    const order: string[] = [];
    const seen = new Set<string>();
    for (const key of [...manualChipOrder, ...activeValueKeyList]) {
      if (!seen.has(key)) {
        seen.add(key);
        order.push(key);
      }
    }
    return order;
  }, [manualChipOrder, activeValueKeyList]);

  const visibleChips = useMemo(() => new Set(chipOrder), [chipOrder]);

  const clearAll = useCallback(() => {
    void setValues(null);
    setManualChipOrder([]);
    setOpenKey(null);
    setExpandedOverride(false);
  }, [setValues]);

  const showChip = useCallback(
    (key: string) => {
      setManualChipOrder((prev) => {
        const next = [...prev];
        for (const activeKey of activeValueKeyList) {
          if (!next.includes(activeKey)) next.push(activeKey);
        }
        if (!next.includes(key)) next.push(key);
        return next;
      });
      const reg = registry.get(key);
      if (reg?.defaultValue !== undefined) {
        setValue(key, reg.defaultValue);
        setOpenKey(null);
      } else {
        setOpenKey(key);
      }
      setExpandedOverride(true);
    },
    [activeValueKeyList, registry, setValue],
  );

  const hideChip = useCallback(
    (key: string) => {
      setManualChipOrder((prev) => prev.filter((k) => k !== key));
      setOpenKey((current) => (current === key ? null : current));
      setValue(key, undefined);
    },
    [setValue],
  );

  const activeFilterCount = activeValueKeyList.length;
  const expanded = expandedOverride ?? activeFilterCount > 0;

  const toggleExpanded = useCallback(() => {
    setExpandedOverride((prev) => !(prev ?? activeFilterCount > 0));
  }, [activeFilterCount]);

  const contextValue = useMemo<FilterBarContextValue>(
    () => ({
      values: currentValues,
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
      currentValues,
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
  const { chipOrder, hideChip } = useFilterBarContext();
  const order = chipOrder.indexOf(filterKey);

  return (
    <ButtonGroup style={{ order }} className={className}>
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

  const hiddenFilters = Array.from(registry.entries()).filter(
    ([key]) => !visibleChips.has(key),
  );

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

function FilterBarContent({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const { expanded, visibleChips } = useFilterBarContext();
  const isVisible = expanded && visibleChips.size > 0;

  return (
    <div
      data-slot="filter-bar-content"
      className={cn(
        "flex items-center gap-2 flex-wrap rounded-lg bg-muted p-1.5",
        !isVisible && "hidden",
        className,
      )}
    >
      <div className="flex items-center gap-2 flex-wrap flex-1">{children}</div>
    </div>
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

  return (
    <InfiniteCommandList query={query}>
      {query.isLoading ? (
        <div className="flex items-center justify-center py-6">
          <Spinner />
        </div>
      ) : (
        <FilterBarOptionItems
          options={Array.from(optionMap.values())}
          selectedValues={selectedValues}
          emptyMessage={emptyMessage}
          onSelect={onSelect}
        />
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

  const value = (values[filterKey] as FilterOption[] | undefined) ?? [];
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

  const firstName = value[0]?.label;
  const extraCount = value.length - 1;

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
          render={<Button variant="outline" size="sm" className="gap-1.5" />}
        >
          {Icon && <Icon />}
          {label}
          {firstName && (
            <Badge variant="filter" color="emphasis">
              {firstName}
            </Badge>
          )}
          {extraCount > 0 && (
            <Badge variant="filter" color="emphasis">
              +{extraCount}
            </Badge>
          )}
          <ChevronDown className="opacity-50" />
        </PopoverTrigger>
        <PopoverContent
          padding="none"
          className={useOptionsQuery ? "w-60" : "w-55"}
          align="start"
        >
          <Command shouldFilter={false}>
            {(searchable || useOptionsQuery) && (
              <CommandInput
                placeholder={
                  searchPlaceholder ?? `Search ${label.toLowerCase()}...`
                }
                value={search}
                onValueChange={setSearch}
              />
            )}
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

function FilterBarDateRange({
  filterKey,
  label,
  icon: Icon = CalendarIcon,
  className,
}: {
  filterKey: string;
  label: string;
  icon?: React.ComponentType<{ className?: string }>;
  className?: string;
}) {
  const { values, setValue, setOpenKey, isVisible, isOpen } = useFilterChip(
    filterKey,
    { label, icon: Icon },
  );

  if (!isVisible) return null;

  const value = (values[filterKey] as DateRangeValue | undefined) ?? {};
  const fromDate = value.from ? new Date(value.from) : undefined;
  const toDate = value.to ? new Date(value.to) : undefined;
  const dateLabel =
    fromDate && toDate
      ? `${formatShortDate(fromDate)} – ${formatShortDate(toDate)}`
      : fromDate
        ? formatShortDate(fromDate)
        : null;

  const handleDayClick = (day: Date) => {
    if (fromDate && !toDate) {
      setValue(filterKey, {
        from: fromDate.toISOString(),
        to: day.toISOString(),
      });
    } else {
      setValue(filterKey, { from: day.toISOString() });
    }
  };

  return (
    <FilterChipShell filterKey={filterKey} label={label} className={className}>
      <Popover
        open={isOpen}
        onOpenChange={(o) => setOpenKey(o ? filterKey : null)}
      >
        <PopoverTrigger
          render={<Button variant="outline" size="sm" className="gap-1.5" />}
        >
          <Icon />
          {label}
          {dateLabel && (
            <Badge variant="filter" color="emphasis">
              {dateLabel}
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

function FilterBarToggle({
  filterKey,
  label,
  icon: Icon,
  activeLabel = "On",
  className,
}: {
  filterKey: string;
  label: string;
  icon?: React.ComponentType<{ className?: string }>;
  activeLabel?: string;
  className?: string;
}) {
  const { values, setValue, isVisible } = useFilterChip(filterKey, {
    label,
    icon: Icon,
    defaultValue: true,
  });

  if (!isVisible) return null;

  const checked = values[filterKey] === true;

  return (
    <FilterChipShell filterKey={filterKey} label={label} className={className}>
      <Button
        variant="outline"
        size="sm"
        aria-pressed={checked}
        className="gap-1.5"
        onClick={() => setValue(filterKey, checked ? undefined : true)}
      >
        {Icon && <Icon />}
        {label}
        {checked && (
          <Badge variant="filter" color="emphasis">
            {activeLabel}
          </Badge>
        )}
      </Button>
    </FilterChipShell>
  );
}

function FilterBarAdd({ className }: { className?: string }) {
  const { registry, visibleChips, chipOrder, showChip } = useFilterBarContext();

  const hiddenFilters = Array.from(registry.entries()).filter(
    ([key]) => !visibleChips.has(key),
  );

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
                style={{ order: chipOrder.length }}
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
  const { clearAll, visibleChips, chipOrder } = useFilterBarContext();

  if (visibleChips.size === 0) return null;

  return (
    <SimpleTooltip content="Clear Filters">
      <Button
        variant="ghost-muted"
        size="sm"
        onClick={clearAll}
        style={{ order: chipOrder.length + 1 }}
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
  FilterBarToggle,
  FilterBarDateRange,
  FilterBarAdd,
  FilterBarClear,
};
