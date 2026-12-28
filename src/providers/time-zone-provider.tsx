import {
  resolveTimeZone,
  TIME_ZONE_COOKIE,
  UNKNOWN_TIME_ZONE_COOKIE,
} from "@/lib/time-zone";
import { cookies } from "next/headers";
import type React from "react";
import ClientTimeZoneProvider from "./client-time-zone-provider";

export async function TimeZoneProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const jar = await cookies();
  const remembered = jar.get(TIME_ZONE_COOKIE)?.value;
  return (
    <ClientTimeZoneProvider
      lastBrowserZone={resolveTimeZone(remembered)}
      unknownZone={jar.get(UNKNOWN_TIME_ZONE_COOKIE)?.value}
    >
      {children}
    </ClientTimeZoneProvider>
  );
}
