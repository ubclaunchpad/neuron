"use client";

import { CalendarDays, Menu, MapPin, UserRound, Users } from "lucide-react";
import { SearchInput } from "@/components/members/search-input";
import {
  CalendarView,
  useFullCalendarContext,
} from "@/components/fullcalendar";
import {
  FilterBar,
  FilterBarAdd,
  FilterBarClear,
  FilterBarContent,
  FilterBarMultiSelect,
  FilterBarRow,
  FilterBarTrigger,
  type FilterOption,
} from "@/components/ui/filter-bar";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { STAFFING_OPTIONS } from "@/lib/class-staffing";
import type { ClassesView } from "../class-list-view";

export const CLASS_FILTER_QUERY_KEY = "classFilters";

type CalendarRange = typeof CalendarView.Week | typeof CalendarView.Day;

type ClassesToolbarProps = {
  view: ClassesView;
  onViewChange: (view: ClassesView) => void;
  search: string;
  onSearchChange: (search: string) => void;
  instructorOptions: FilterOption[];
  locationOptions: FilterOption[];
  /** Staffing controls only exist for users who can manage volunteers. */
  canStaff: boolean;
  onCalendarRangeChange: (range: CalendarRange) => void;
};

export function ClassesToolbar({
  view,
  onViewChange,
  search,
  onSearchChange,
  instructorOptions,
  locationOptions,
  canStaff,
  onCalendarRangeChange,
}: ClassesToolbarProps) {
  const { isNarrow, viewType } = useFullCalendarContext();

  return (
    <FilterBar queryKey={CLASS_FILTER_QUERY_KEY} className="px-5 pb-4 sm:px-9">
      <FilterBarRow>
        <SearchInput
          query={search}
          onQueryChange={onSearchChange}
          placeholder="Search classes…"
          inputLabel="Search classes"
          className="h-8 min-w-40 flex-1 sm:max-w-72 [&_input]:h-full [&_input]:py-1"
        />
        <FilterBarTrigger />
        <div className="ml-auto flex shrink-0 items-center gap-2">
          {view === "schedule" && (
            <ToggleGroup
              type="single"
              variant="outline"
              size="sm"
              aria-label="Schedule range"
              value={viewType ?? CalendarView.Week}
              onValueChange={(value) => {
                if (value === CalendarView.Week || value === CalendarView.Day)
                  onCalendarRangeChange(value);
              }}
            >
              <ToggleGroupItem
                value={CalendarView.Week}
                aria-label="Week view"
                disabled={isNarrow}
                className="h-8"
                title={
                  isNarrow ? "Week view needs more calendar space" : undefined
                }
              >
                Week
              </ToggleGroupItem>
              <ToggleGroupItem
                value={CalendarView.Day}
                aria-label="Day view"
                className="h-8"
              >
                Day
              </ToggleGroupItem>
            </ToggleGroup>
          )}
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            aria-label="Classes view"
            value={view}
            onValueChange={(value) => {
              if (value === "list" || value === "schedule") onViewChange(value);
            }}
          >
            <ToggleGroupItem
              value="list"
              aria-label="List view"
              title="List view"
              className="size-8 p-0"
            >
              <Menu />
            </ToggleGroupItem>
            <ToggleGroupItem
              value="schedule"
              aria-label="Schedule view"
              title="Schedule view"
              className="size-8 p-0"
            >
              <CalendarDays />
            </ToggleGroupItem>
          </ToggleGroup>
        </div>
      </FilterBarRow>
      <FilterBarContent>
        {canStaff && (
          <FilterBarMultiSelect
            filterKey="staffing"
            label="Staffing"
            icon={Users}
            options={STAFFING_OPTIONS}
            multiple
            searchable={false}
          />
        )}
        <FilterBarMultiSelect
          filterKey="instructors"
          label="Instructor"
          icon={UserRound}
          options={instructorOptions}
          multiple
          searchPlaceholder="Search instructors…"
        />
        <FilterBarMultiSelect
          filterKey="locations"
          label="Location / online"
          icon={MapPin}
          options={locationOptions}
          multiple
          searchPlaceholder="Search locations…"
        />
        <FilterBarAdd />
        <FilterBarClear />
      </FilterBarContent>
    </FilterBar>
  );
}
