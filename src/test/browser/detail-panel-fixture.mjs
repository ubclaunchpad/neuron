/** Browser-console fixture for the real detail pages; never sends mutations. */
export function installDetailPanelFixture(mode, delay = 700) {
  if (
    !["localhost", "127.0.0.1"].includes(globalThis.location.hostname) ||
    !["cancel", "delete", "publish", "navigation"].includes(mode)
  ) {
    throw new Error(
      "Use a local demo page and cancel, delete, publish, or navigation mode",
    );
  }
  const originalFetch = globalThis.fetch.bind(globalThis);
  const fixture = { calls: [], committed: false };
  const procedure = {
    cancel: "shift.cancel",
    delete: "class.delete",
    publish: "class.publish",
  }[mode];

  async function fixtureFetch(input, init) {
    const url = new URL(String(input), globalThis.location.origin);
    const names = url.pathname.split("/api/")[1]?.split(",") ?? [];
    if ((init?.method ?? "GET").toUpperCase() !== "GET") {
      if (names.length !== 1 || names[0] !== procedure) {
        throw new Error("Fixture blocked an unexpected mutation");
      }
      fixture.calls.push(names[0]);
      fixture.committed = true;
      return Response.json([{ result: { data: { json: {} } } }]);
    }
    const response = await originalFetch(input, init);
    if (
      !names.some((name) =>
        ["class.byId", "class.list", "shift.byId", "coverage.byId"].includes(
          name,
        ),
      )
    ) {
      return response;
    }
    const body = await response.json();
    await new Promise((resolve) => setTimeout(resolve, delay));
    names.forEach((name, index) => {
      const data = body[index]?.result?.data;
      if (!data) return;
      if (mode === "publish" && name === "class.byId") {
        data.json.published = fixture.committed;
      }
      if (mode === "cancel" && name === "shift.byId" && fixture.committed) {
        data.json.canceled = true;
      }
      if (mode === "delete" && name === "class.list" && fixture.committed) {
        // Empty the browser's list to remove the opener and exercise the empty state.
        data.json = { ...data.json, classes: [] };
        delete data.meta;
      }
    });
    return Response.json(body);
  }
  globalThis.fetch = fixtureFetch;
  return {
    calls: fixture.calls,
    confirm(selector) {
      if (globalThis.fetch !== fixtureFetch)
        throw new Error("Reinstall fixture after reload");
      const control = globalThis.document.querySelector(selector);
      if (!control) throw new Error("Confirmation control is missing");
      control.click();
    },
    captureNavigation(itemLabel) {
      const selectors = [
        `[aria-label="Previous ${itemLabel}"]`,
        `[aria-label="Next ${itemLabel}"]`,
        '[aria-label="Close aside"]',
      ];
      const controls = selectors.map((selector) =>
        globalThis.document.querySelector(selector),
      );
      if (controls.some((control) => !control))
        throw new Error("Navigation is missing");
      return () => {
        for (const slot of ["aside-heading", "aside-body"]) {
          if (
            globalThis.document.querySelectorAll(`[data-slot="${slot}"]`)
              .length !== 1
          ) {
            throw new Error(`Expected one ${slot} after navigation`);
          }
        }
        selectors.forEach((selector, index) => {
          if (
            !controls[index].isConnected ||
            globalThis.document.querySelector(selector) !== controls[index]
          ) {
            throw new Error(`Control was remounted: ${selector}`);
          }
        });
      };
    },
    restore() {
      globalThis.fetch = originalFetch;
    },
  };
}
