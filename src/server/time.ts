import { addDays, formatISO, parseISO } from "date-fns";
import { formatInTimeZone } from "date-fns-tz";

export function toDayStringInTz(date: Date, timezone: string): string {
  return formatInTimeZone(date, timezone, "yyyy-MM-dd");
}

export function parseDayString(day: string): Date {
  // day is YYYY-MM-DD; treat as ISO date at midnight UTC for arithmetic, but
  // we only ever compare day strings, so this is primarily for +N day math.
  return parseISO(`${day}T00:00:00Z`);
}

export function addDaysToDayString(day: string, days: number): string {
  const d = addDays(parseDayString(day), days);
  return formatISO(d, { representation: "date" });
}

export function isoDateOnly(d: Date): string {
  return formatISO(d, { representation: "date" });
}

