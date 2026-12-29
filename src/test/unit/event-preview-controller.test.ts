import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CLOSE_DELAY_MS,
  createEventPreviewController,
  OPEN_DELAY_MS,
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
  controller = createEventPreviewController(() => underMouse);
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

  it("stays open while the mouse is on the card", () => {
    openByMouse("a");
    moveMouse(null);
    controller.enterCard();
    wait(OPEN_DELAY_MS);
    expect(shown()).toBe("a");

    controller.leaveCard();
    controller.hover("a");
    wait(OPEN_DELAY_MS);
    expect(shown()).toBe("a");

    moveMouse(null);
    controller.enterCard();
    controller.leaveCard();
    wait(CLOSE_DELAY_MS);
    expect(shown()).toBeNull();
  });

  it("stays open when the card is entered before the event is left", () => {
    openByMouse("a");
    controller.enterCard();
    moveMouse(null);
    wait(OPEN_DELAY_MS);
    expect(shown()).toBe("a");
  });

  it("forgets the card once it closes under the mouse", () => {
    openByMouse("a");
    controller.enterCard();
    moveMouse(null);
    controller.close();
    openByMouse("b");
    moveMouse(null);
    wait(CLOSE_DELAY_MS);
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
  it.each(["scroll", "moveDays"] as const)(
    "after %s, waits for rest and opens the event that arrived",
    (move) => {
      openByMouse("a");
      controller[move]();
      expect(shown()).toBeNull();
      underMouse = "b";
      wait(OPEN_DELAY_MS - 1);
      controller[move]();
      wait(OPEN_DELAY_MS - 1);
      expect(shown()).toBeNull();
      wait(1);
      expect(shown()).toBe("b");
    },
  );

  it("cancels the pending hover when a glide starts", () => {
    moveMouse("a");
    wait(OPEN_DELAY_MS - 10);
    const seen = vi.fn();
    controller.subscribe(seen);
    for (let frame = 0; frame < 100; frame++) {
      controller.moveDays();
      wait(16);
    }
    expect(seen).not.toHaveBeenCalled();
  });

  it("does not restart the wait for small movements after resting", () => {
    openByMouse("a");
    controller.scroll();
    wait(OPEN_DELAY_MS - 1);
    controller.hover("a");
    wait(1);
    expect(shown()).toBe("a");
  });

  it("opens nothing after a touch swipe", () => {
    moveMouse("a");
    controller.touch();
    controller.moveDays();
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
    controller.scroll();
    wait(OPEN_DELAY_MS);
    expect(shown()).toBe("b");
  });

  it("closes when the days move", () => {
    controller.focus("b");
    controller.moveDays();
    expect(shown()).toBeNull();
  });

  it("gives way to a deliberate hover only after its delay", () => {
    controller.focus("b");
    moveMouse("a");
    expect(shown()).toBe("b");
    controller.leaveCard();
    wait(OPEN_DELAY_MS);
    expect(shown()).toBe("a");
    // The focus left behind no longer owns the card.
    controller.blur();
    expect(shown()).toBe("a");
  });

  it("closes on blur", () => {
    controller.focus("b");
    controller.blur();
    expect(shown()).toBeNull();
  });
});
