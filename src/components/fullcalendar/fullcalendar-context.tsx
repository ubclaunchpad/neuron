"use client";

import { Temporal } from "@/lib/temporal";
import {
  type CalendarController,
  useCalendarController,
} from "@fullcalendar/react";
import {
  createContext,
  useContext,
  useMemo,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";

type FullCalendarContextValue = {
  controller: CalendarController;
  currentDate: Temporal.PlainDate;
  setCurrentDate: Dispatch<SetStateAction<Temporal.PlainDate>>;
  isNarrow: boolean;
  setIsNarrow: Dispatch<SetStateAction<boolean>>;
  viewType: string | undefined;
};

const FullCalendarContext = createContext<FullCalendarContextValue | null>(
  null,
);

export function FullCalendarProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const controller = useCalendarController();
  const [currentDate, setCurrentDate] = useState<Temporal.PlainDate>(() =>
    Temporal.Now.plainDateISO(),
  );
  const [isNarrow, setIsNarrow] = useState(false);

  const viewType = controller.view?.type;

  const value = useMemo(
    () => ({
      controller,
      currentDate,
      setCurrentDate,
      isNarrow,
      setIsNarrow,
      viewType,
    }),
    [controller, currentDate, isNarrow, viewType],
  );

  return (
    <FullCalendarContext.Provider value={value}>
      {children}
    </FullCalendarContext.Provider>
  );
}

export function useFullCalendarContext() {
  const context = useContext(FullCalendarContext);
  if (!context)
    throw new Error(
      "useFullCalendarContext must be used within FullCalendarProvider",
    );
  return context;
}
