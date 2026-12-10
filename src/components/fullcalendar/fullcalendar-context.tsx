"use client";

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
  const [isNarrow, setIsNarrow] = useState(false);

  const viewType = controller.view?.type;

  const value = useMemo(
    () => ({
      controller,
      isNarrow,
      setIsNarrow,
      viewType,
    }),
    [controller, isNarrow, viewType],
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
