import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { UNKNOWN_TIME_ZONE_COOKIE } from "@/lib/time-zone";
import ClientTimeZoneProvider, {
  useTimeZones,
} from "@/providers/client-time-zone-provider";

const mocks = vi.hoisted(() => ({
  user: undefined as { timeZone: string | null } | undefined,
  cookie: undefined as string | undefined,
  unknownCookie: undefined as string | undefined,
}));

vi.mock("@/providers/client-auth-provider", () => ({
  useAuth: () => ({ user: mocks.user }),
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => {
      const value =
        name === UNKNOWN_TIME_ZONE_COOKIE ? mocks.unknownCookie : mocks.cookie;
      return value === undefined ? undefined : { value };
    },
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
  mocks.unknownCookie = undefined;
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

  it("doesn't render a saved zone the browser reported it can't use", async () => {
    mocks.user = { timeZone: "America/Toronto" };
    mocks.cookie = "Asia/Tokyo";
    const { TimeZoneProvider } = await import("@/providers/time-zone-provider");
    const renderPage = async () =>
      renderToString(
        await TimeZoneProvider({ children: createElement(Zones) }),
      );
    mocks.unknownCookie = "America/Toronto";
    expect(await renderPage()).toBe("Asia/Tokyo|Asia/Tokyo");
    // The cookie is about one zone, so a newly chosen one is used.
    mocks.unknownCookie = "America/Coyhaique";
    expect(await renderPage()).toBe("America/Toronto|Asia/Tokyo");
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
