"use client";

import {
  BookOpen,
  CalendarCheck,
  CircleAlert,
  MapPin,
  Star,
  Tag,
  UserCheck,
  UserRound,
} from "lucide-react";
import { CLASS_CATEGORIES } from "@/components/classes/constants";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { SearchInput } from "@/components/ui/search-input";
import {
  FilterBar,
  FilterBarRow,
  FilterBarTrigger,
  FilterBarContent,
  FilterBarMultiSelect,
  FilterBarDateRange,
  FilterBarAdd,
  FilterBarClear,
  type FilterOption,
} from "@/components/ui/filter-bar";
import { WithPermission } from "@/components/utils/with-permission";
import { fullName } from "@/lib/full-name";
import { CoverageRequestCategory } from "@/models/api/coverage";
import { useCurrentTime } from "@/hooks/use-current-time";
import { useDisplayTimeZone } from "@/providers/client-time-zone-provider";
import { clientApi } from "@/trpc/client";
import {
  COVERAGE_FILTERS_QUERY_KEY,
  COVERAGE_TAB_LABELS,
  LOCATION_TYPE_FILTER_OPTIONS,
  PREFERRED_CLASS_FILTER_OPTIONS,
  SCHEDULE_FIT_FILTER_OPTIONS,
  type CoverageTab,
} from "@/components/coverage/constants";
import { useCoverageTab } from "@/components/coverage/filters/hooks/use-coverage-tab";
import { useCoverageSearch } from "@/components/coverage/filters/hooks/use-coverage-filter-params";

const CLASS_CATEGORY_OPTIONS: FilterOption[] = CLASS_CATEGORIES.map(
  (category) => ({ label: category, value: category }),
);

const REASON_CATEGORY_OPTIONS: FilterOption[] =
  CoverageRequestCategory.values.map((value) => ({
    label: CoverageRequestCategory.getName(value),
    value,
  }));

function useVolunteerFilterOptions(search: string, enabled: boolean) {
  return clientApi.volunteer.list.useInfiniteQuery(
    { search: search.trim() || undefined, perPage: 20 },
    {
      enabled,
      meta: { suppressToast: true },
      getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
      placeholderData: (prev) => prev,
      select: (data) => ({
        ...data,
        pages: data.pages.map((page) => ({
          ...page,
          data: page.data.map((volunteer) => ({
            value: volunteer.id,
            label: volunteer.preferredName
              ? `${volunteer.preferredName} ${volunteer.lastName}`
              : fullName(volunteer),
          })),
        })),
      }),
    },
  );
}

export function CoverageFilters() {
  const [tab, setTab, tabs] = useCoverageTab();
  const [search, setSearch] = useCoverageSearch();
  const now = useCurrentTime();
  const timeZone = useDisplayTimeZone();

  const { data: availableClasses } = clientApi.class.forSelect.useQuery();

  const classOptions = (availableClasses ?? []).map((c) => ({
    label: c.name,
    value: c.id,
  }));

  return (
    <FilterBar queryKey={COVERAGE_FILTERS_QUERY_KEY}>
      <FilterBarRow>
        <ToggleGroup
          className="flex-wrap"
          type="single"
          variant="tab"
          size="sm"
          spacing={0.5}
          value={tab}
          onValueChange={(value) => {
            if (value) void setTab(value as CoverageTab);
          }}
        >
          {tabs.map((t) => (
            <ToggleGroupItem key={t} value={t}>
              {COVERAGE_TAB_LABELS[t]}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>

        <FilterBarTrigger />

        <SearchInput
          size="sm"
          query={search}
          onQueryChange={(value) => void setSearch(value || null)}
          placeholder="Search coverage requests..."
          aria-label="Search coverage requests"
          className="min-w-0 flex-1 basis-56 sm:ml-auto sm:max-w-72"
        />
      </FilterBarRow>

      <FilterBarContent>
        <FilterBarMultiSelect
          filterKey="classes"
          label="Class"
          icon={BookOpen}
          options={classOptions}
          multiple={true}
          searchPlaceholder="Search classes..."
          emptyMessage="No classes found."
        />

        <FilterBarDateRange
          filterKey="dateRange"
          label="Date Range"
          today={now.toZonedDateTimeISO(timeZone).toPlainDate()}
          timeZone={timeZone}
        />

        <FilterBarMultiSelect
          filterKey="locations"
          label="Location"
          icon={MapPin}
          options={LOCATION_TYPE_FILTER_OPTIONS}
          multiple={true}
          searchable={false}
        />

        <FilterBarMultiSelect
          filterKey="classCategories"
          label="Class Category"
          icon={Tag}
          options={CLASS_CATEGORY_OPTIONS}
          multiple={true}
          searchPlaceholder="Search categories..."
          emptyMessage="No categories found."
        />

        <WithPermission permissions={{ permission: { classes: ["prefer"] } }}>
          <FilterBarMultiSelect
            filterKey="preferredClasses"
            label="Preferred Classes"
            icon={Star}
            options={PREFERRED_CLASS_FILTER_OPTIONS}
            multiple={false}
            searchable={false}
          />
        </WithPermission>

        <WithPermission permissions={{ permission: { coverage: ["fill"] } }}>
          <FilterBarMultiSelect
            filterKey="scheduleFit"
            label="Schedule Fit"
            icon={CalendarCheck}
            options={SCHEDULE_FIT_FILTER_OPTIONS}
            multiple={true}
            searchable={false}
          />
        </WithPermission>

        <WithPermission permissions={{ permission: { shifts: ["view-all"] } }}>
          <FilterBarMultiSelect
            filterKey="categories"
            label="Reason Category"
            icon={CircleAlert}
            options={REASON_CATEGORY_OPTIONS}
            multiple={true}
            searchable={false}
          />
        </WithPermission>

        <WithPermission
          permissions={{
            permissions: {
              statements: [{ shifts: ["view-all"] }, { users: ["view"] }],
              connector: "AND",
            },
          }}
        >
          <FilterBarMultiSelect
            filterKey="requestedBy"
            label="Requested By"
            icon={UserRound}
            useOptionsQuery={useVolunteerFilterOptions}
            multiple={true}
            searchPlaceholder="Search volunteers..."
            emptyMessage="No volunteers found."
          />

          <FilterBarMultiSelect
            filterKey="coveredBy"
            label="Covered By"
            icon={UserCheck}
            useOptionsQuery={useVolunteerFilterOptions}
            multiple={true}
            searchPlaceholder="Search volunteers..."
            emptyMessage="No volunteers found."
          />
        </WithPermission>

        <FilterBarAdd />
        <FilterBarClear />
      </FilterBarContent>
    </FilterBar>
  );
}
