"use client";

// Adapted from https://github.com/gr3enk/shadcn-ui-monthpicker.
import * as React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { Temporal } from "@/lib/temporal";
import { cn } from "@/lib/utils";
import { buttonVariants } from "./button";

type Month = {
  number: number;
  name: string;
};

const MONTHS: Month[][] = [
  [
    { number: 1, name: "Jan" },
    { number: 2, name: "Feb" },
    { number: 3, name: "Mar" },
  ],
  [
    { number: 4, name: "Apr" },
    { number: 5, name: "May" },
    { number: 6, name: "Jun" },
  ],
  [
    { number: 7, name: "Jul" },
    { number: 8, name: "Aug" },
    { number: 9, name: "Sep" },
  ],
  [
    { number: 10, name: "Oct" },
    { number: 11, name: "Nov" },
    { number: 12, name: "Dec" },
  ],
];

type ButtonVariant =
  | "default"
  | "outline"
  | "ghost"
  | "link"
  | "destructive"
  | "secondary"
  | null
  | undefined;

type MonthCalProps = {
  selectedMonth?: Temporal.PlainYearMonth;
  onMonthSelect?: (month: Temporal.PlainYearMonth) => void;
  onYearForward?: () => void;
  onYearBackward?: () => void;
  callbacks?: {
    yearLabel?: (year: number) => string;
    monthLabel?: (month: Month) => string;
  };
  variant?: {
    calendar?: {
      main?: ButtonVariant;
      selected?: ButtonVariant;
    };
    chevrons?: ButtonVariant;
  };
  minMonth?: Temporal.PlainYearMonth;
  maxMonth?: Temporal.PlainYearMonth;
  disabledMonths?: Temporal.PlainYearMonth[];
};

function MonthPicker({
  onMonthSelect,
  selectedMonth,
  minMonth,
  maxMonth,
  disabledMonths,
  callbacks,
  onYearBackward,
  onYearForward,
  variant,
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement> & MonthCalProps) {
  return (
    <div className={cn("w-60 min-w-[200px] p-3", className)} {...props}>
      <div className="flex w-full flex-col space-y-4 sm:flex-row sm:space-y-0 sm:space-x-4">
        <div className="w-full space-y-4">
          <MonthCal
            onMonthSelect={onMonthSelect}
            callbacks={callbacks}
            selectedMonth={selectedMonth}
            onYearBackward={onYearBackward}
            onYearForward={onYearForward}
            variant={variant}
            minMonth={minMonth}
            maxMonth={maxMonth}
            disabledMonths={disabledMonths}
          />
        </div>
      </div>
    </div>
  );
}

function MonthCal({
  selectedMonth,
  onMonthSelect,
  callbacks,
  variant,
  minMonth,
  maxMonth,
  disabledMonths,
  onYearBackward,
  onYearForward,
}: MonthCalProps) {
  const [year, setYear] = React.useState(
    () => selectedMonth?.year ?? Temporal.Now.plainDateISO().year,
  );
  const [month, setMonth] = React.useState(
    () => selectedMonth?.month ?? Temporal.Now.plainDateISO().month,
  );
  const [menuYear, setMenuYear] = React.useState(year);

  React.useEffect(() => {
    if (!selectedMonth) return;
    setYear(selectedMonth.year);
    setMonth(selectedMonth.month);
    setMenuYear(selectedMonth.year);
  }, [selectedMonth]);

  const normalizedMinMonth =
    minMonth &&
    maxMonth &&
    Temporal.PlainYearMonth.compare(minMonth, maxMonth) > 0
      ? maxMonth
      : minMonth;

  return (
    <>
      <div className="relative mb-3 flex items-center justify-center pt-1">
        <div className="text-sm font-medium" aria-live="polite">
          {callbacks?.yearLabel ? callbacks.yearLabel(menuYear) : menuYear}
        </div>
        <div className="flex items-center space-x-1">
          <button
            type="button"
            onClick={() => {
              setMenuYear(menuYear - 1);
              onYearBackward?.();
            }}
            className={cn(
              buttonVariants({ variant: variant?.chevrons ?? "outline" }),
              "absolute left-1 inline-flex h-7 w-7 items-center justify-center p-0",
            )}
            aria-label={`Show ${menuYear - 1}`}
          >
            <ChevronLeft className="h-4 w-4 opacity-50" />
          </button>
          <button
            type="button"
            onClick={() => {
              setMenuYear(menuYear + 1);
              onYearForward?.();
            }}
            className={cn(
              buttonVariants({ variant: variant?.chevrons ?? "outline" }),
              "absolute right-1 inline-flex h-7 w-7 items-center justify-center p-0",
            )}
            aria-label={`Show ${menuYear + 1}`}
          >
            <ChevronRight className="h-4 w-4 opacity-50" />
          </button>
        </div>
      </div>
      <div
        role="grid"
        aria-label={`Months in ${menuYear}`}
        className="space-y-2"
      >
        {MONTHS.map((monthRow, row) => (
          <div key={`row-${row}`} role="row" className="grid grid-cols-3 gap-2">
            {monthRow.map((monthOption) => {
              const optionYearMonth = Temporal.PlainYearMonth.from({
                year: menuYear,
                month: monthOption.number,
              });
              const isSelected =
                month === monthOption.number && menuYear === year;
              const isDisabled =
                (maxMonth
                  ? Temporal.PlainYearMonth.compare(optionYearMonth, maxMonth) >
                    0
                  : false) ||
                (normalizedMinMonth
                  ? Temporal.PlainYearMonth.compare(
                      optionYearMonth,
                      normalizedMinMonth,
                    ) < 0
                  : false) ||
                (disabledMonths?.some((disabled) =>
                  disabled.equals(optionYearMonth),
                ) ??
                  false);

              return (
                <div
                  key={monthOption.number}
                  role="gridcell"
                  className="relative h-9 p-0 text-center text-sm focus-within:z-20"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setMonth(monthOption.number);
                      setYear(menuYear);
                      onMonthSelect?.(optionYearMonth);
                    }}
                    disabled={isDisabled}
                    className={cn(
                      buttonVariants({
                        variant: isSelected
                          ? (variant?.calendar?.selected ?? "default")
                          : (variant?.calendar?.main ?? "ghost"),
                      }),
                      "h-full w-full rounded-md p-0 font-normal aria-selected:opacity-100",
                    )}
                    aria-label={`Choose ${monthOption.name} ${menuYear}`}
                    aria-selected={isSelected}
                  >
                    {callbacks?.monthLabel
                      ? callbacks.monthLabel(monthOption)
                      : monthOption.name}
                  </button>
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </>
  );
}

MonthPicker.displayName = "MonthPicker";

export { MonthPicker };
