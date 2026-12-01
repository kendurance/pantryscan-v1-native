import type { SQLiteDatabase } from "expo-sqlite";

import { rescheduleAllReminders } from "./notifications";

import type { PantryItem } from "@/db/pantry";

jest.mock("@/lib/notifications-module", () => ({
  importNotifications: async () => jest.requireMock("expo-notifications"),
}));

jest.mock("expo-notifications", () => ({
  setNotificationHandler: jest.fn(),
  setNotificationChannelAsync: jest.fn(),
  requestPermissionsAsync: jest.fn().mockResolvedValue({ status: "granted" }),
  scheduleNotificationAsync: jest.fn(),
  cancelScheduledNotificationAsync: jest.fn().mockResolvedValue(undefined),
  AndroidImportance: { DEFAULT: 3 },
  SchedulableTriggerInputTypes: { DATE: "date", TIME_INTERVAL: "timeInterval" },
}));

jest.mock("@/db/pantry", () => ({
  listPantryItemsWithExpiry: jest.fn(),
  setPantryItemNotification: jest.fn().mockResolvedValue(undefined),
}));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const Notifications = require("expo-notifications") as {
  scheduleNotificationAsync: jest.Mock;
  cancelScheduledNotificationAsync: jest.Mock;
};

// eslint-disable-next-line @typescript-eslint/no-require-imports
const pantry = require("@/db/pantry") as {
  listPantryItemsWithExpiry: jest.Mock;
  setPantryItemNotification: jest.Mock;
};

const db = {} as SQLiteDatabase;
const schedule = { reminderLeadDays: 3, reminderTime: { hour: 9, minute: 0 } };

/** An expiry far enough out that a reminder can always be scheduled. */
function futureIso(daysAhead = 30): string {
  const date = new Date();
  date.setDate(date.getDate() + daysAhead);
  return `${date.getFullYear()}-${`${date.getMonth() + 1}`.padStart(2, "0")}-${`${date.getDate()}`.padStart(2, "0")}`;
}

function item(overrides: Partial<PantryItem>): PantryItem {
  return {
    id: 1,
    barcode: "1",
    name: "Milk",
    addedAt: "2026-01-01T00:00:00.000Z",
    expiresOn: futureIso(),
    ...overrides,
  };
}

afterEach(() => {
  jest.useRealTimers();
  jest.clearAllMocks();
});

describe("rescheduleAllReminders", () => {
  it("schedules new reminders, stores their ids, then cancels the old ones", async () => {
    pantry.listPantryItemsWithExpiry.mockResolvedValue([
      item({ id: 1, notificationId: "old-1" }),
      item({ id: 2, name: "Eggs", notificationId: "old-2" }),
    ]);
    Notifications.scheduleNotificationAsync
      .mockResolvedValueOnce("new-1")
      .mockResolvedValueOnce("new-2");

    const result = await rescheduleAllReminders(db, schedule);

    expect(result).toEqual({ rescheduled: 2, failed: 0 });
    expect(pantry.setPantryItemNotification).toHaveBeenCalledWith(db, 1, "new-1");
    expect(pantry.setPantryItemNotification).toHaveBeenCalledWith(db, 2, "new-2");
    expect(Notifications.cancelScheduledNotificationAsync).toHaveBeenCalledWith("old-1");
    expect(Notifications.cancelScheduledNotificationAsync).toHaveBeenCalledWith("old-2");

    // The new id is stored before the old reminder is cancelled.
    const stored = pantry.setPantryItemNotification.mock.invocationCallOrder[0];
    const cancelled =
      Notifications.cancelScheduledNotificationAsync.mock.invocationCallOrder[0];
    expect(stored).toBeLessThan(cancelled);
  });

  it("only touches items that have an expiry date", async () => {
    pantry.listPantryItemsWithExpiry.mockResolvedValue([]);

    const result = await rescheduleAllReminders(db, schedule);

    expect(result).toEqual({ rescheduled: 0, failed: 0 });
    expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
  });

  it("clears the stored id when no reminder time is left", async () => {
    // Noon on the expiry day: the 9 AM reminder is already behind us.
    jest.useFakeTimers({ now: new Date(2026, 5, 10, 12, 0) });
    pantry.listPantryItemsWithExpiry.mockResolvedValue([
      item({ expiresOn: "2026-06-10", notificationId: "old-1" }),
    ]);

    await rescheduleAllReminders(db, schedule);

    expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
    expect(pantry.setPantryItemNotification).toHaveBeenCalledWith(db, 1, null);
    expect(Notifications.cancelScheduledNotificationAsync).toHaveBeenCalledWith("old-1");
  });

  it("keeps the old reminder and drops the new one when storing fails", async () => {
    pantry.listPantryItemsWithExpiry.mockResolvedValue([
      item({ id: 1, notificationId: "old-1" }),
      item({ id: 2, notificationId: "old-2" }),
    ]);
    Notifications.scheduleNotificationAsync
      .mockResolvedValueOnce("new-1")
      .mockResolvedValueOnce("new-2");
    pantry.setPantryItemNotification.mockRejectedValueOnce(new Error("disk full"));

    const result = await rescheduleAllReminders(db, schedule);

    expect(result).toEqual({ rescheduled: 1, failed: 1 });
    expect(Notifications.cancelScheduledNotificationAsync).toHaveBeenCalledWith("new-1");
    expect(Notifications.cancelScheduledNotificationAsync).not.toHaveBeenCalledWith("old-1");
    // The loop carried on with the second item.
    expect(Notifications.cancelScheduledNotificationAsync).toHaveBeenCalledWith("old-2");
  });
});
