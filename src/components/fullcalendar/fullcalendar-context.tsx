"use client";

import {
  type CalendarController,
  useCalendarController,
} from "@fullcalendar/react";
import { createContext, useContext, useMemo } from "react";

type FullCalendarContextValue = {
  controller: CalendarController;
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

  const viewType = controller.view?.type;

  const value = useMemo(
    () => ({
      controller,
      viewType,
    }),
    [controller, viewType],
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
