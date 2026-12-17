import { useSyncExternalStore } from "react";
import type { CalendarLayout } from "./leaderCalendarModel";

const PHONE = "(max-width: 720px)";
const media = () => typeof window !== "undefined" && typeof window.matchMedia === "function" ? window.matchMedia(PHONE) : null;

function subscribe(onChange: () => void) {
  const list = media();
  list?.addEventListener("change", onChange);
  return () => list?.removeEventListener("change", onChange);
}

/** Week on phones (720px and narrower), month elsewhere; month without a window so server renders are stable. */
export function useCalendarLayout(forced?: CalendarLayout): CalendarLayout {
  const phone = useSyncExternalStore(subscribe, () => media()?.matches ?? false, () => false);
  return forced ?? (phone ? "week" : "month");
}
