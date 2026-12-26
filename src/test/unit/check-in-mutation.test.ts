import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { TRPCClientError, type TRPCLink } from "@trpc/client";
import { getQueryKey } from "@trpc/react-query";
import { observable } from "@trpc/server/observable";
import { createElement, type ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Temporal } from "@/lib/temporal";
import type {
  ListShiftWithPersonalStatus,
  ShiftAttendanceSummary,
} from "@/models/shift";
import { useDashboardCheckIn } from "@/components/dashboard/dashboard-checkin-widget";
import { useCheckInMutation } from "@/components/schedule/use-check-in-mutation";
import { clientApi } from "@/trpc/client";
import type { AppRouter, RouterOutputs } from "@/trpc/types";

type ShiftPage = RouterOutputs["shift"]["list"];

const startAt = Temporal.Instant.from("2026-12-21T18:00Z");
const beforeClose = startAt.add({ minutes: 29, seconds: 55 });
const afterClose = startAt.add({ minutes: 30, seconds: 5 });
const shift: ListShiftWithPersonalStatus = {
  id: "shift",
  date: "2026-12-21",
  startAt,
  endAt: startAt.add({ hours: 1 }),
  canceled: false,
  termPublished: true,
  status: "inprogress",
  className: "Chair Fit",
  classDescription: null,
  assigned: true,
  attendance: undefined,
};
const attendance: ShiftAttendanceSummary = {
  shiftId: shift.id,
  volunteerUserId: "volunteer",
  status: "late",
  checkedInAt: beforeClose,
};
const month = (...shifts: ShiftPage["shifts"]): ShiftPage => ({
  cursor: "2026-12",
  shifts,
  nextCursor: "2027-01",
  prevCursor: "2026-11",
});
const rangeKey = ["shift-range", "2026-12", null, null, null];
const listKey = getQueryKey(clientApi.shift.list, undefined, "query");

let queryClient: QueryClient;
let respond: ((error?: Error) => void) | undefined;

// Hold each check-in until the test answers it.
const link: TRPCLink<AppRouter> = () => () =>
  observable((observer) => {
    respond = (error) => {
      if (error) return observer.error(TRPCClientError.from(error));
      observer.next({ result: { type: "data", data: attendance } });
      observer.complete();
    };
  });

// Server rendering runs the real hooks against the cache without a DOM. It does
// not run effects, so set the clock and render again to move time forward.
function run<T>(useHook: () => T): T {
  let result!: T;
  function Harness() {
    result = useHook();
    return null;
  }
  const withClient = (children: ReactNode) =>
    createElement(QueryClientProvider, { client: queryClient }, children);
  renderToString(
    withClient(
      createElement(
        clientApi.Provider,
        {
          client: clientApi.createClient({ links: [link] }),
          queryClient,
        } as Parameters<typeof clientApi.Provider>[0],
        createElement(Harness),
      ),
    ),
  );
  return result;
}
const setTime = (now: Temporal.Instant) =>
  vi.setSystemTime(now.epochMilliseconds);
const tile = () => run(useDashboardCheckIn);
const checkIn = () =>
  run(() => useCheckInMutation({ showSuccessToast: false })).mutateAsync({
    shiftId: shift.id,
  });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.spyOn(Temporal.Now, "instant").mockImplementation(() =>
    Temporal.Instant.fromEpochMilliseconds(Date.now()),
  );
  setTime(beforeClose);
  respond = undefined;
  queryClient = new QueryClient();
  queryClient.setQueryData(rangeKey, [month(shift)]);
  queryClient.setQueryData(listKey, month(shift));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  queryClient.clear();
});

it("drops an unanswered shift when the window closes", () => {
  expect(tile()?.shift.id).toBe(shift.id);
  setTime(afterClose);
  expect(tile()).toBeUndefined();
});

it("keeps the shift through a check-in that crosses closing, before any refetch", async () => {
  const saved = checkIn();
  await vi.waitFor(() => expect(respond).toBeDefined());
  setTime(afterClose);
  expect(tile()?.shift.attendance).toBeUndefined();
  expect(tile()?.shift.id).toBe(shift.id);

  respond!();
  await saved;
  expect(tile()?.shift.attendance).toEqual(attendance);
  expect(queryClient.getQueryData<ShiftPage>(listKey)?.shifts[0]).toEqual({
    ...shift,
    attendance,
  });
  // The recorded attendance still has to be confirmed by the server.
  for (const queryKey of [rangeKey, listKey])
    expect(queryClient.getQueryState(queryKey)?.isInvalidated).toBe(true);
});

it("releases the shift when a check-in fails after closing", async () => {
  const saved = checkIn();
  await vi.waitFor(() => expect(respond).toBeDefined());
  setTime(afterClose);
  respond!(new Error("Offline"));
  await expect(saved).rejects.toThrow("Offline");
  expect(tile()).toBeUndefined();
});

it("ignores a refetch that started before the check-in", async () => {
  let finishRefetch!: (page: ShiftPage) => void;
  const refetch = queryClient
    .fetchQuery({
      queryKey: listKey,
      queryFn: () =>
        new Promise<ShiftPage>((resolve) => (finishRefetch = resolve)),
    })
    .catch(() => undefined);
  const saved = checkIn();
  await vi.waitFor(() => expect(respond).toBeDefined());
  respond!();
  await saved;
  finishRefetch(month(shift));
  await refetch;
  expect(queryClient.getQueryData<ShiftPage>(listKey)?.shifts[0]).toMatchObject(
    { attendance },
  );
});

it("leaves other shifts and rosters unchanged", async () => {
  const other = { ...shift, id: "other" };
  const roster = { ...shift, attendance: [], coverageRequests: [] };
  queryClient.setQueryData(listKey, month(other, roster));
  const saved = checkIn();
  await vi.waitFor(() => expect(respond).toBeDefined());
  respond!();
  await saved;
  expect(queryClient.getQueryData<ShiftPage>(listKey)?.shifts).toEqual([
    other,
    roster,
  ]);
});
