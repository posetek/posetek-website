import { useMemo, useState } from "react";
import { monthOfWeek, monthWeeks } from "../../organization-leader/leaderCalendarModel";
import { useCalendarLayout } from "../../organization-leader/useCalendarLayout";
import { mondayOf } from "./scheduleModel";

type Bounds = { first: string; last: string };
export type CoachPeriod = ReturnType<typeof useCoachPeriod>;

/** A single Monday anchor survives a change in viewport. Snapshots cannot page beyond publication. */
export function useCoachPeriod(today: string, bounds?: Bounds) {
  const layout = useCalendarLayout();
  const [selected, select] = useState("");
  const anchor = selected || mondayOf(today);
  const weekStart = bounds && anchor < bounds.first ? bounds.first : bounds && anchor > bounds.last ? bounds.last : anchor;
  const weeks = useMemo(() => layout === "month" ? monthWeeks(monthOfWeek(weekStart)) : [weekStart], [weekStart, layout]);
  return { layout, weekStart, weeks, select, bounds };
}
