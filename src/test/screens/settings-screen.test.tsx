import {
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import { Appearance } from "react-native";

import SettingsScreen from "@/app/settings";
import { getPreferences, resetPreferencesForTests } from "@/lib/preferences";
import { preferencesStorage } from "@/lib/preferences-storage";

const mockReschedule = jest.fn();
jest.mock("@/api/queries", () => ({
  useRescheduleReminders: () => mockReschedule,
}));

jest.mock("@/lib/notifications", () => ({
  notificationsSupported: true,
  getNotificationPermission: jest.fn().mockResolvedValue("granted"),
  ensureNotificationSetup: jest.fn().mockResolvedValue(true),
  sendTestReminder: jest.fn().mockResolvedValue(true),
}));

jest.mock("@/lib/toast", () => ({
  toast: { success: jest.fn(), error: jest.fn(), info: jest.fn() },
}));

// The native segmented control has no Jest renderer; a row of buttons with the
// same `onChange` event shape stands in for it.
jest.mock("@expo/ui/community/segmented-control", () => {
  const { Pressable, Text } = jest.requireActual("react-native");
  return {
    SegmentedControl: ({
      values,
      onChange,
    }: {
      values: string[];
      onChange: (event: {
        nativeEvent: { selectedSegmentIndex: number; value: string };
      }) => void;
    }) =>
      values.map((value, index) => (
        <Pressable
          key={value}
          accessibilityRole="button"
          accessibilityLabel={`Theme ${value}`}
          onPress={() =>
            onChange({ nativeEvent: { selectedSegmentIndex: index, value } })
          }
        >
          <Text>{value}</Text>
        </Pressable>
      )),
  };
});

// eslint-disable-next-line @typescript-eslint/no-require-imports
const notifications = require("@/lib/notifications") as {
  getNotificationPermission: jest.Mock;
  sendTestReminder: jest.Mock;
};

beforeEach(() => {
  // The in-memory store from the Jest setup outlives each test.
  (
    preferencesStorage as typeof preferencesStorage & { clear: () => void }
  ).clear();
  resetPreferencesForTests();
  jest.spyOn(Appearance, "setColorScheme").mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.clearAllMocks();
});

describe("SettingsScreen", () => {
  it("summarises the default reminder schedule", async () => {
    await render(<SettingsScreen />);

    expect(
      screen.getByText(
        /^You'll get a reminder 3 days before an item expires, at 9:00/,
      ),
    ).toBeTruthy();
  });

  it("saves a new lead time and reschedules existing reminders", async () => {
    await render(<SettingsScreen />);

    await fireEvent.press(
      screen.getByRole("button", { name: "7 days before" }),
    );

    expect(getPreferences().reminderLeadDays).toBe(7);
    expect(mockReschedule).toHaveBeenCalledTimes(1);
    expect(
      screen.getByText(/^You'll get a reminder 7 days before an item expires/),
    ).toBeTruthy();
  });

  it("does not reschedule when the current lead time is tapped again", async () => {
    await render(<SettingsScreen />);

    await fireEvent.press(
      screen.getByRole("button", { name: "3 days before" }),
    );

    expect(mockReschedule).not.toHaveBeenCalled();
  });

  it("switches the theme without rescheduling reminders", async () => {
    await render(<SettingsScreen />);

    await fireEvent.press(screen.getByRole("button", { name: "Theme Dark" }));

    expect(getPreferences().theme).toBe("dark");
    expect(Appearance.setColorScheme).toHaveBeenCalledWith("dark");
    expect(mockReschedule).not.toHaveBeenCalled();
  });

  it("shows the notification permission once it is known", async () => {
    await render(<SettingsScreen />);

    await waitFor(() =>
      expect(screen.getByText("Notifications allowed")).toBeTruthy(),
    );
  });

  it("offers a way back into settings when notifications are denied", async () => {
    notifications.getNotificationPermission.mockResolvedValue("denied");

    await render(<SettingsScreen />);

    await waitFor(() =>
      expect(screen.getByText("Notifications off")).toBeTruthy(),
    );
    expect(screen.getByRole("button", { name: "Open settings" })).toBeTruthy();
  });

  it("sends a test reminder with the current schedule", async () => {
    await render(<SettingsScreen />);

    await fireEvent.press(
      screen.getByRole("button", { name: "Send a test reminder" }),
    );

    await waitFor(() =>
      expect(notifications.sendTestReminder).toHaveBeenCalledWith(
        expect.objectContaining({ reminderLeadDays: 3 }),
      ),
    );
  });

  it("credits Open Food Facts", async () => {
    await render(<SettingsScreen />);

    expect(screen.getByText("Product data from Open Food Facts")).toBeTruthy();
  });

  it("toggles undo after removing", async () => {
    await render(<SettingsScreen />);

    await fireEvent(
      screen.getByRole("switch", { name: "Undo after removing" }),
      "valueChange",
      false,
    );

    expect(getPreferences().undoRemove).toBe(false);
  });

  it("toggles the scan beep and vibration separately", async () => {
    await render(<SettingsScreen />);

    await fireEvent(
      screen.getByRole("switch", { name: "Beep on scan" }),
      "valueChange",
      false,
    );

    expect(getPreferences().scanSound).toBe(false);
    expect(getPreferences().scanHaptics).toBe(true);
  });
});
