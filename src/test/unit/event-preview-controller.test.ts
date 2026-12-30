import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CLOSE_DELAY_MS,
  createEventPreviewController,
  OPEN_DELAY_MS,
} from "@/components/fullcalendar/event-preview-controller";

let controller: ReturnType<typeof createEventPreviewController<string>>;

const shown = () => controller.getPreview()?.target ?? null;
const wait = (ms: number) => vi.advanceTimersByTime(ms);
const openByMouse = (target: string) => {
  controller.hover(target);
  wait(OPEN_DELAY_MS);
  expect(shown()).toBe(target);
};

beforeEach(() => {
  vi.useFakeTimers();
  controller = createEventPreviewController<string>();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("previewing the event under the mouse", () => {
  it("opens after the delay, which moving within the event does not restart", () => {
    controller.hover("a");
    wait(OPEN_DELAY_MS - 1);
    controller.hover("a");
    expect(shown()).toBeNull();
    wait(1);
    expect(shown()).toBe("a");
  });

  it("opens nothing while crossing events", () => {
    for (const event of ["a", "b", null]) {
      controller.hover(event);
      wait(OPEN_DELAY_MS - 1);
    }
    wait(OPEN_DELAY_MS);
    expect(shown()).toBeNull();
  });

  it("switches at once to a neighbour while a card is open", () => {
    openByMouse("a");
    controller.hover(null);
    wait(CLOSE_DELAY_MS - 1);
    controller.hover("b");
    expect(shown()).toBe("b");
    wait(OPEN_DELAY_MS);
    expect(shown()).toBe("b");
  });

  it("closes shortly after the mouse leaves", () => {
    openByMouse("a");
    controller.hover(null);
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
    controller.hover(null);
    openByMouse("a");
  });

  it("cancels a pending preview without claiming to have closed one", () => {
    controller.hover("a");
    expect(controller.close()).toBe(false);
    wait(OPEN_DELAY_MS);
    expect(shown()).toBeNull();
  });

  it.each(["scroll", "moveAway"] as const)(
    "closes on %s until the mouse moves, even on the same event",
    (move) => {
      openByMouse("a");
      controller[move]();
      wait(OPEN_DELAY_MS);
      expect(shown()).toBeNull();
      openByMouse("a");
    },
  );
});

describe("previewing the focused event", () => {
  it("opens at once, replaces a pending hover and closes on blur", () => {
    controller.hover("a");
    controller.focus("b");
    wait(OPEN_DELAY_MS);
    expect(shown()).toBe("b");
    controller.blur();
    expect(shown()).toBeNull();
  });

  it("leaves a pending hover to open after blur", () => {
    controller.focus("b");
    controller.hover("a");
    controller.blur();
    expect(shown()).toBeNull();
    wait(OPEN_DELAY_MS);
    expect(shown()).toBe("a");
  });

  it("survives scrolling, but not the days moving", () => {
    controller.focus("b");
    controller.scroll();
    expect(shown()).toBe("b");
    controller.moveAway();
    expect(shown()).toBeNull();
  });

  it("gives way to a hover, which blur then leaves open", () => {
    controller.focus("b");
    openByMouse("a");
    controller.blur();
    expect(shown()).toBe("a");
  });
});
