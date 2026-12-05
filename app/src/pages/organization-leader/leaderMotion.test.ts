import { afterEach, describe, expect, it, vi } from "vitest";
import { onLeaderEntry } from "./leaderMotion";

function device(initiallyReduced = false) {
  const changes = new Set<() => void>();
  const preference = {
    matches: initiallyReduced,
    addEventListener: (_type: string, handler: () => void) => changes.add(handler),
    removeEventListener: (_type: string, handler: () => void) => changes.delete(handler),
  };
  let intersect = (_visible: boolean) => {};
  class Observer {
    constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
      intersect = visible => callback([{ isIntersecting: visible }]);
    }
    observe() {}
    disconnect() {}
  }
  const events = new EventTarget();
  vi.stubGlobal("window", { addEventListener: events.addEventListener.bind(events), removeEventListener: events.removeEventListener.bind(events), matchMedia: () => preference, IntersectionObserver: Observer });
  vi.stubGlobal("IntersectionObserver", Observer);
  return {
    beforePrint: () => events.dispatchEvent(new Event("beforeprint")),
    visible: (value: boolean) => intersect(value),
    reduce: (value: boolean) => { preference.matches = value; changes.forEach(handler => handler()); },
  };
}

afterEach(() => vi.unstubAllGlobals());

describe("organization leader report entrances", () => {
  it("plays the loaded section on entry and ignores callbacks after leaving the report", () => {
    const screen = device();
    const play = vi.fn(), settle = vi.fn();
    const leave = onLeaderEntry({} as Element, play, settle);
    screen.visible(false);
    expect(play).not.toHaveBeenCalled();
    screen.visible(true);
    screen.visible(true);
    expect(play).toHaveBeenCalledTimes(1);
    leave();
    screen.visible(true);
    screen.reduce(true);
    expect(play).toHaveBeenCalledTimes(1);
    expect(settle).not.toHaveBeenCalled();
  });

  it("settles a pending entrance on Reduce and permits motion for the next loaded report", () => {
    const screen = device();
    const play = vi.fn(), settle = vi.fn();
    const leave = onLeaderEntry({} as Element, play, settle);
    screen.reduce(true);
    screen.reduce(false);
    screen.visible(true);
    expect(settle).toHaveBeenCalledOnce();
    expect(play).not.toHaveBeenCalled();
    leave();
    onLeaderEntry({} as Element, play, settle);
    screen.visible(true);
    expect(play).toHaveBeenCalledOnce();
  });

  it("finishes pending and active entrances for the printed report", () => {
    const screen = device();
    const play = vi.fn(), settle = vi.fn();
    onLeaderEntry({} as Element, play, settle);
    screen.visible(true);
    onLeaderEntry({} as Element, play, settle);
    screen.beforePrint();
    screen.visible(true);
    expect(settle).toHaveBeenCalledTimes(2);
    expect(play).toHaveBeenCalledOnce();
  });

  it("loads settled under reduced motion, including after the preference changes", () => {
    const screen = device(true);
    const play = vi.fn(), settle = vi.fn();
    onLeaderEntry({} as Element, play, settle);
    screen.reduce(false);
    screen.visible(true);
    expect(settle).toHaveBeenCalledOnce();
    expect(play).not.toHaveBeenCalled();
  });
});
