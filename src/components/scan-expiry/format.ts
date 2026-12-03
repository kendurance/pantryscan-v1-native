import { fromIsoDate } from "@/lib/iso-date";

/** "650 MB", "2.4 GB". */
export function formatBytes(bytes: number): string {
  const GB = 1024 ** 3;
  if (bytes >= GB) return `${(bytes / GB).toFixed(1)} GB`;
  return `${Math.max(1, Math.round(bytes / 1024 ** 2))} MB`;
}

/** "Dec 5, 2026" in the device's language. */
export function formatDate(iso: string): string {
  return fromIsoDate(iso).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}
