import { fromIsoDate } from "@/lib/iso-date";
import type { Preferences, ReminderTime } from "@/lib/preferences";

/** The preferences that decide when a reminder fires. */
export type ReminderSchedule = Pick<
  Preferences,
  "reminderLeadDays" | "reminderTime"
>;

const MsPerDay = 86_400_000;

function atTime(date: Date, { hour, minute }: ReminderTime): Date {
  const result = new Date(date);
  result.setHours(hour, minute, 0, 0);
  return result;
}

function addDays(date: Date, days: number): Date {
  const result = new Date(date);
  // `setDate` rather than adding milliseconds, so a DST change mid-range
  // does not shift the time of day.
  result.setDate(result.getDate() + days);
  return result;
}

function startOfDay(date: Date): Date {
  const result = new Date(date);
  result.setHours(0, 0, 0, 0);
  return result;
}

/**
 * When the reminder for an expiry date should fire, or null when no useful
 * time is left.
 *
 * Normally this is `reminderLeadDays` before expiry at `reminderTime`. If that
 * moment has already passed (an item added the day before it expires, with a
 * 3-day lead), the reminder falls back to the next `reminderTime` that is still
 * on or before the expiry date, rather than being skipped.
 */
export function reminderDateFor(
  expiresOn: string,
  { reminderLeadDays, reminderTime }: ReminderSchedule,
  now: Date = new Date(),
): Date | null {
  const expiry = fromIsoDate(expiresOn);

  const ideal = atTime(addDays(expiry, -reminderLeadDays), reminderTime);
  if (ideal > now) return ideal;

  let next = atTime(now, reminderTime);
  if (next <= now) next = addDays(next, 1);

  return next <= atTime(expiry, reminderTime) ? next : null;
}

/** Whole calendar days from the day `fireAt` falls on to the expiry date. */
function daysLeftAt(fireAt: Date, expiresOn: string): number {
  return Math.round(
    (fromIsoDate(expiresOn).getTime() - startOfDay(fireAt).getTime()) / MsPerDay,
  );
}

/**
 * The notification body. Content is fixed when a local notification is
 * scheduled, so the wording is computed for the moment it will fire.
 */
export function reminderBody(
  name: string,
  fireAt: Date,
  expiresOn: string,
): string {
  const days = daysLeftAt(fireAt, expiresOn);
  if (days <= 0) return `${name} expires today.`;
  if (days === 1) return `${name} expires tomorrow.`;
  return `${name} expires in ${days} days.`;
}

export const ReminderTitle = "Use it or lose it";

/** "on the day", "1 day before", "3 days before". */
export function leadDaysPhrase(days: number): string {
  if (days === 0) return "on the day";
  return days === 1 ? "1 day before" : `${days} days before`;
}

/** The reminder time in the device's locale, such as "9:00 AM". */
export function formatReminderTime({ hour, minute }: ReminderTime): string {
  return new Date(2000, 0, 1, hour, minute).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
}

/** "You'll get a reminder 3 days before an item expires, at 9:00 AM." */
export function describeReminderSchedule({
  reminderLeadDays,
  reminderTime,
}: ReminderSchedule): string {
  const when =
    reminderLeadDays === 0
      ? "on the day an item expires"
      : `${leadDaysPhrase(reminderLeadDays)} an item expires`;
  return `You'll get a reminder ${when}, at ${formatReminderTime(reminderTime)}.`;
}
