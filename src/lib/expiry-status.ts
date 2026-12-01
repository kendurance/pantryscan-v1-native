import { daysUntil } from "@/lib/iso-date";

/**
 * How urgent an item's expiry is, which drives both its wording and its color.
 * `soon` covers today through the reminder lead time.
 */
export type ExpiryTone = "expired" | "soon" | "later" | "none";

export type ExpiryStatus = { tone: ExpiryTone; text: string };

/**
 * Describes an expiry date relative to today.
 *
 * `leadDays` is the reminder lead time, so an item reads as "soon" exactly when
 * its reminder is due or has already fired.
 */
export function expiryStatus(
  expiresOn: string | undefined,
  leadDays: number,
): ExpiryStatus {
  if (!expiresOn) return { tone: "none", text: "No expiry set" };

  const days = daysUntil(expiresOn);
  if (days === -1) return { tone: "expired", text: "Expired yesterday" };
  if (days < 0) return { tone: "expired", text: `Expired ${-days} days ago` };
  if (days === 0) return { tone: "soon", text: "Expires today" };
  if (days === 1) return { tone: "soon", text: "Expires tomorrow" };
  return {
    tone: days <= leadDays ? "soon" : "later",
    text: `Expires in ${days} days`,
  };
}
