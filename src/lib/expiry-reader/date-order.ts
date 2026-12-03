import type { DateOrder } from "./types";

/**
 * Reads the device's day/month order from the built-in `Intl` (D10), so
 * 05/12/27 means May 12 in the US and 5 December elsewhere. Falls back to
 * month first if the runtime cannot say.
 */
export function deviceDateOrder(locale?: string): DateOrder {
  try {
    const parts = new Intl.DateTimeFormat(locale, {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date(2026, 11, 31));
    const day = parts.findIndex((part) => part.type === "day");
    const month = parts.findIndex((part) => part.type === "month");
    if (day === -1 || month === -1) return "mdy";
    return day < month ? "dmy" : "mdy";
  } catch {
    return "mdy";
  }
}
