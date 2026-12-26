import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ClientTimeZoneProvider, {
  useTimeZones,
} from "@/providers/client-time-zone-provider";

const mocks = vi.hoisted(() => ({
  user: undefined as { timeZone: string | null } | undefined,
  cookie: undefined as string | undefined,
}));

vi.mock("@/providers/client-auth-provider", () => ({
  useAuth: () => ({ user: mocks.user }),
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: () =>
      mocks.cookie === undefined ? undefined : { value: mocks.cookie },
  }),
}));

function Zones() {
  const { timeZone, browserTimeZone } = useTimeZones();
  return `${timeZone}|${browserTimeZone}`;
}

const render = (lastBrowserZone: string) => {
  const props = { lastBrowserZone, children: createElement(Zones) };
  return renderToString(createElement(ClientTimeZoneProvider, props));
};

beforeEach(() => {
  mocks.user = undefined;
  mocks.cookie = undefined;
});

// The client hydrates with the same value, so what the server renders here is
// also the first thing the browser renders.
describe("time zone during server rendering", () => {
  it("uses the browser's last known zone rather than the server's", () => {
    expect(render("Asia/Tokyo")).toBe("Asia/Tokyo|Asia/Tokyo");
  });

  it("prefers the zone the user saved", () => {
    mocks.user = { timeZone: "America/Toronto" };
    expect(render("Asia/Tokyo")).toBe("America/Toronto|Asia/Tokyo");
  });

  it.each([null, "Mars/Olympus"])("ignores %s as a saved zone", (timeZone) => {
    mocks.user = { timeZone };
    expect(render("Asia/Tokyo")).toBe("Asia/Tokyo|Asia/Tokyo");
  });

  it.each([
    ["Asia/Tokyo", "Asia/Tokyo"],
    ["Mars/Olympus", "America/Vancouver"],
    [undefined, "America/Vancouver"],
  ])("reads a cookie of %s as %s", async (cookie, expected) => {
    mocks.cookie = cookie;
    const { TimeZoneProvider } = await import("@/providers/time-zone-provider");
    const element = await TimeZoneProvider({
      children: createElement(Zones),
    });
    expect(renderToString(element)).toBe(`${expected}|${expected}`);
  });
});
