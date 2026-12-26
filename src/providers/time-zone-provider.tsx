import { resolveTimeZone, TIME_ZONE_COOKIE } from "@/lib/time-zone";
import { cookies } from "next/headers";
import type React from "react";
import ClientTimeZoneProvider from "./client-time-zone-provider";

export async function TimeZoneProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const remembered = (await cookies()).get(TIME_ZONE_COOKIE)?.value;
  return (
    <ClientTimeZoneProvider lastBrowserZone={resolveTimeZone(remembered)}>
      {children}
    </ClientTimeZoneProvider>
  );
}
