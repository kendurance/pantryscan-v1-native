import { isRunningInExpoGo } from "expo";
import type { SQLiteDatabase } from "expo-sqlite";
import { Platform } from "react-native";

import {
  listPantryItemsWithExpiry,
  setPantryItemNotification,
} from "@/db/pantry";
import { toIsoDate } from "@/lib/iso-date";
import { importNotifications } from "@/lib/notifications-module";
import {
  ReminderTitle,
  reminderBody,
  reminderDateFor,
  type ReminderSchedule,
} from "@/lib/reminders";

/** Android requires a channel; a notification without one silently does nothing. */
const ExpiryChannelId = "expiry";

/**
 * Whether local notifications can be used at all.
 *
 * `expo-notifications` was stripped of Android push support in Expo Go as of
 * SDK 53, and its entry point registers a device-push-token listener at import
 * time. On Android + Expo Go that listener *throws*, so the module cannot even
 * be imported. Hence the dynamic import below and this guard around it.
 * Local notifications work normally in a development build.
 */
export const notificationsSupported =
  Platform.OS !== "web" && !(Platform.OS === "android" && isRunningInExpoGo());

/**
 * Loads `expo-notifications` on demand.
 *
 * Exported so the labs screen can drive the module directly without
 * duplicating the Expo Go guard below.
 *
 * A static import would run the module's side effects during bundle
 * evaluation, crashing the whole app on Android + Expo Go before any screen
 * renders. Importing it only when it is both supported and needed keeps the
 * app usable there, minus the reminders.
 */
export async function loadNotifications() {
  if (!notificationsSupported) return null;

  const Notifications = await importNotifications();

  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });

  return Notifications;
}

/**
 * Creates the Android channel and requests permission.
 * Returns whether notifications may actually be posted.
 */
export async function ensureNotificationSetup(): Promise<boolean> {
  const Notifications = await loadNotifications();
  if (!Notifications) return false;

  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync(ExpiryChannelId, {
      name: "Expiry alerts",
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }

  const { status } = await Notifications.requestPermissionsAsync();
  return status === "granted";
}

export type NotificationPermission =
  | "granted"
  | "denied"
  | "undetermined"
  /** Web, or Android Expo Go: notifications cannot be used at all. */
  | "unavailable";

/** Reads the permission state without prompting. */
export async function getNotificationPermission(): Promise<NotificationPermission> {
  const Notifications = await loadNotifications();
  if (!Notifications) return "unavailable";

  const { status } = await Notifications.getPermissionsAsync();
  return status;
}

/**
 * Schedules an expiry reminder, returning its identifier so it can be
 * cancelled later. Returns null when nothing was scheduled: no expiry date,
 * unsupported runtime, permission withheld, or no reminder time left before
 * the item expires.
 */
export async function scheduleExpiryReminder(
  item: { name: string; expiresOn?: string },
  schedule: ReminderSchedule,
): Promise<string | null> {
  if (!item.expiresOn || !notificationsSupported) return null;

  const fireAt = reminderDateFor(item.expiresOn, schedule);
  if (!fireAt) return null;

  const Notifications = await loadNotifications();
  if (!Notifications) return null;

  const granted = await ensureNotificationSetup();
  if (!granted) return null;

  return Notifications.scheduleNotificationAsync({
    content: {
      title: ReminderTitle,
      body: reminderBody(item.name, fireAt, item.expiresOn),
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      date: fireAt,
      channelId: ExpiryChannelId,
    },
  });
}

/** Cancels a previously scheduled reminder, tolerating an already-gone id. */
export async function cancelExpiryReminder(
  notificationId: string | undefined,
): Promise<void> {
  if (!notificationId || !notificationsSupported) return;

  const Notifications = await loadNotifications();
  if (!Notifications) return;

  try {
    await Notifications.cancelScheduledNotificationAsync(notificationId);
  } catch {
    // Already fired or cancelled; nothing to clean up.
  }
}

/** How long after tapping "Send a test reminder" it arrives. */
const TestReminderDelaySeconds = 5;

/**
 * Sends a sample reminder a few seconds from now, worded exactly as a real one
 * for an item expiring at the end of the configured lead time. Returns false
 * when it could not be sent (unsupported runtime or permission withheld).
 */
export async function sendTestReminder(
  schedule: ReminderSchedule,
): Promise<boolean> {
  const Notifications = await loadNotifications();
  if (!Notifications) return false;

  const granted = await ensureNotificationSetup();
  if (!granted) return false;

  const fireAt = new Date();
  const expiry = new Date(fireAt);
  expiry.setDate(expiry.getDate() + schedule.reminderLeadDays);
  const expiresOn = toIsoDate(expiry);

  await Notifications.scheduleNotificationAsync({
    content: {
      title: ReminderTitle,
      body: reminderBody("Your milk (test)", fireAt, expiresOn),
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
      seconds: TestReminderDelaySeconds,
      channelId: ExpiryChannelId,
    },
  });
  return true;
}

export type RescheduleResult = { rescheduled: number; failed: number };

/**
 * Replaces every item's reminder after the schedule changes.
 *
 * Per item, the same order as an expiry edit: schedule the new reminder, store
 * its id, then cancel the old one. A failure part way through leaves that item
 * with its old reminder rather than none, and the loop carries on with the
 * rest.
 */
export async function rescheduleAllReminders(
  db: SQLiteDatabase,
  schedule: ReminderSchedule,
): Promise<RescheduleResult> {
  const items = await listPantryItemsWithExpiry(db);
  const result: RescheduleResult = { rescheduled: 0, failed: 0 };

  for (const item of items) {
    let newId: string | null = null;
    let stored = false;
    try {
      newId = await scheduleExpiryReminder(item, schedule);
      await setPantryItemNotification(db, item.id, newId);
      stored = true;
      await cancelExpiryReminder(item.notificationId);
      result.rescheduled += 1;
    } catch {
      // Only drop the new reminder if the row never started pointing at it.
      if (!stored) await cancelExpiryReminder(newId ?? undefined);
      result.failed += 1;
    }
  }

  return result;
}
