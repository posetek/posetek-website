import { shiftDate } from "../pages/insights/lib/expandedQuery";

export type Dates = { startDate: string; endDate: string };

export function realDay(day: string) {
  const stamp = Date.parse(day + "T12:00:00Z");
  return /^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isFinite(stamp) && new Date(stamp).toISOString().slice(0, 10) === day;
}

// Calculate from Pacific calendar labels in UTC so a DST transition never shifts the week.
export function reportWeek(day: string, today: string, offset = 0): Dates {
  const daysSinceMonday = (new Date(day + "T12:00:00Z").getUTCDay() + 6) % 7;
  const startDate = shiftDate(day, 7 * offset - daysSinceMonday);
  const sunday = shiftDate(startDate, 6);
  return { startDate, endDate: sunday < today ? sunday : today };
}

// Complete Monday–Sunday weeks supported by the callable's four-digit ISO calendar.
export const firstScheduleDay = "0001-01-01";
export const lastScheduleDay = "9999-12-26";

export function scheduleMonday(day: string) {
  if (!realDay(day) || day < firstScheduleDay || day > lastScheduleDay) return null;
  return reportWeek(day, day).startDate;
}
