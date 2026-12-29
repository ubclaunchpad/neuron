import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CLOSE_DELAY_MS,
  createEventPreviewController,
  OPEN_DELAY_MS,
  RETURN_FOCUS_MS,
  WHEEL_WINDOW_MS,
} from "@/components/fullcalendar/event-preview-controller";

/** The event under the mouse, as `:hover` would report it. */
let underMouse: string | null;
let controller: ReturnType<typeof createEventPreviewController<string>>;

const shown = () => controller.getPreview()?.target ?? null;
const wait = (ms: number) => vi.advanceTimersByTime(ms);
/** Moves the mouse itself, rather than what is under it. */
const moveMouse = (target: string | null) => {
  underMouse = target;
  controller.hover(target);
};
const openByMouse = (target: string) => {
  moveMouse(target);
  wait(OPEN_DELAY_MS);
  expect(shown()).toBe(target);
};

beforeEach(() => {
  vi.useFakeTimers();
  underMouse = null;
  controller = createEventPreviewController<string>();
  controller.connect(() => underMouse);
});
afterEach(() => {
  vi.useRealTimers();
});

describe("previewing the event under the mouse", () => {
  it("opens after the delay, which moving within the event does not restart", () => {
    moveMouse("a");
    wait(OPEN_DELAY_MS - 1);
    controller.hover("a");
    expect(shown()).toBeNull();
    wait(1);
    expect(shown()).toBe("a");
  });

  it("opens nothing while crossing events", () => {
    for (const event of ["a", "b", "c", null]) {
      moveMouse(event);
      wait(OPEN_DELAY_MS - 1);
    }
    wait(OPEN_DELAY_MS);
    expect(shown()).toBeNull();
  });

  it("switches at once to a neighbour while a card is open", () => {
    openByMouse("a");
    moveMouse(null);
    wait(CLOSE_DELAY_MS - 1);
    moveMouse("b");
    expect(shown()).toBe("b");
    wait(OPEN_DELAY_MS);
    expect(shown()).toBe("b");
  });

  it("closes shortly after the mouse leaves", () => {
    openByMouse("a");
    moveMouse(null);
    wait(CLOSE_DELAY_MS - 1);
    expect(shown()).toBe("a");
    wait(1);
    expect(shown()).toBeNull();
  });

  it("stays dismissed until the mouse leaves the event", () => {
    openByMouse("a");
    expect(controller.close()).toBe(true);
    controller.hover("a");
    wait(OPEN_DELAY_MS);
    expect(shown()).toBeNull();
    moveMouse(null);
    openByMouse("a");
  });

  it("cancels a pending preview without claiming to have closed one", () => {
    moveMouse("a");
    expect(controller.close()).toBe(false);
    wait(OPEN_DELAY_MS);
    expect(shown()).toBeNull();
  });
});

describe("events moving under a still mouse", () => {
  it.each(["scroll", "moveAway"] as const)(
    "after a wheel gesture and %s, waits for rest and opens the event that arrived",
    (move) => {
      openByMouse("a");
      controller.wheel();
      controller[move]();
      expect(shown()).toBeNull();
      underMouse = "b";
      // The glide outlasts the wheel events.
      wait(OPEN_DELAY_MS - 1);
      controller[move]();
      wait(OPEN_DELAY_MS - 1);
      expect(shown()).toBeNull();
      wait(1);
      expect(shown()).toBe("b");
    },
  );

  it.each(["scroll", "moveAway"] as const)(
    "opens nothing after %s without a wheel gesture",
    (move) => {
      openByMouse("a");
      underMouse = "b";
      controller[move]();
      wait(OPEN_DELAY_MS);
      expect(shown()).toBeNull();
    },
  );

  it("keeps the open card when the wheel moves nothing", () => {
    openByMouse("a");
    controller.wheel();
    wait(OPEN_DELAY_MS);
    expect(shown()).toBe("a");
  });

  it("keeps a dismissed card closed when the wheel moves nothing", () => {
    openByMouse("a");
    controller.close();
    controller.wheel();
    wait(OPEN_DELAY_MS);
    expect(shown()).toBeNull();
  });

  it("ignores movement long after the wheel stopped", () => {
    openByMouse("a");
    controller.wheel();
    wait(WHEEL_WINDOW_MS);
    controller.moveAway();
    wait(OPEN_DELAY_MS);
    expect(shown()).toBeNull();
  });

  it("opens the event scrolled in just after leaving another", () => {
    openByMouse("a");
    moveMouse(null);
    controller.wheel();
    controller.scroll();
    expect(shown()).toBeNull();
    underMouse = "b";
    wait(OPEN_DELAY_MS);
    expect(shown()).toBe("b");
  });

  it("still closes when the wheel turns just after leaving", () => {
    openByMouse("a");
    moveMouse(null);
    controller.wheel();
    wait(CLOSE_DELAY_MS);
    expect(shown()).toBeNull();
  });

  it.each(["wheel", "hover"] as const)(
    "shows nothing during a glide after %s",
    (start) => {
      moveMouse("a");
      if (start === "wheel") {
        controller.close();
        controller.wheel();
      }
      const seen = vi.fn();
      controller.subscribe(seen);
      for (let frame = 0; frame < 100; frame++) {
        controller.moveAway();
        wait(16);
      }
      expect(seen).not.toHaveBeenCalled();
      wait(OPEN_DELAY_MS);
      expect(shown()).toBe("a");
    },
  );

  it("does not reopen what was dismissed during a glide", () => {
    openByMouse("a");
    controller.wheel();
    controller.moveAway();
    controller.close();
    controller.moveAway();
    wait(OPEN_DELAY_MS);
    expect(shown()).toBeNull();
  });

  it("does not restart the wait for small movements after resting", () => {
    openByMouse("a");
    controller.wheel();
    controller.scroll();
    wait(OPEN_DELAY_MS - 1);
    controller.hover("a");
    wait(1);
    expect(shown()).toBe("a");
  });

  it.each(["scroll", "moveAway"] as const)(
    "lets the mouse reopen what %s closed, without leaving the event",
    (move) => {
      openByMouse("a");
      controller[move]();
      expect(shown()).toBeNull();
      openByMouse("a");
    },
  );

  it("does nothing once disconnected", () => {
    const disconnect = controller.connect(() => "a");
    openByMouse("a");
    disconnect();
    expect(shown()).toBeNull();
    controller.wheel();
    wait(OPEN_DELAY_MS);
    expect(shown()).toBeNull();
  });
});

describe("previewing the focused event", () => {
  it("opens at once and replaces a pending hover", () => {
    moveMouse("a");
    controller.focus("b");
    expect(shown()).toBe("b");
    wait(OPEN_DELAY_MS);
    expect(shown()).toBe("b");
  });

  it("survives scrolling, even with another event under the mouse", () => {
    moveMouse("a");
    controller.focus("b");
    controller.wheel();
    controller.scroll();
    wait(OPEN_DELAY_MS);
    expect(shown()).toBe("b");
  });

  it("still gives way to a deliberate hover when something scrolls", () => {
    controller.focus("b");
    moveMouse("a");
    controller.wheel();
    controller.scroll();
    wait(OPEN_DELAY_MS);
    expect(shown()).toBe("a");
  });

  it("closes when the days move", () => {
    controller.focus("b");
    controller.moveAway();
    expect(shown()).toBeNull();
  });

  it("gives way to a deliberate hover only after its delay", () => {
    controller.focus("b");
    moveMouse("a");
    expect(shown()).toBe("b");
    wait(OPEN_DELAY_MS);
    expect(shown()).toBe("a");
    // The focus left behind no longer owns the card.
    controller.blur();
    expect(shown()).toBe("a");
  });

  it("opens the event under the mouse once scrolled out of view", () => {
    controller.focus("b");
    underMouse = "a";
    controller.wheel();
    controller.scroll();
    controller.moveAway();
    expect(shown()).toBeNull();
    wait(OPEN_DELAY_MS);
    expect(shown()).toBe("a");
  });

  it("lets the mouse take over the event it was already on", () => {
    openByMouse("a");
    controller.focus("b");
    controller.hover("a");
    wait(OPEN_DELAY_MS);
    expect(shown()).toBe("a");
  });

  it("hands the focused event over to a mouse resting on it", () => {
    controller.focus("b");
    moveMouse("b");
    wait(OPEN_DELAY_MS);
    controller.blur();
    expect(shown()).toBe("b");
    moveMouse(null);
    wait(CLOSE_DELAY_MS);
    expect(shown()).toBeNull();
  });

  it("ignores focus from a long press", () => {
    controller.touch();
    wait(RETURN_FOCUS_MS * 2);
    controller.focus("b");
    expect(shown()).toBeNull();
    controller.act();
    wait(RETURN_FOCUS_MS);
    controller.focus("b");
    expect(shown()).toBe("b");
  });

  it("ignores focus returned by an action, but not later navigation", () => {
    controller.act();
    wait(RETURN_FOCUS_MS - 1);
    controller.focus("b");
    expect(shown()).toBeNull();
    // Screen readers can move focus without a key reaching the page.
    wait(1);
    controller.focus("b");
    expect(shown()).toBe("b");
  });

  it("opens when tabbing right after an action", () => {
    controller.act();
    controller.tab();
    controller.focus("b");
    expect(shown()).toBe("b");
  });

  it("closes on blur", () => {
    controller.focus("b");
    controller.blur();
    expect(shown()).toBeNull();
  });
});
