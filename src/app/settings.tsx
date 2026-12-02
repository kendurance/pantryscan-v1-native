import { DateTimePicker } from "@expo/ui/community/datetime-picker";
import { SegmentedControl } from "@expo/ui/community/segmented-control";
import Constants from "expo-constants";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import {
  AppState,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  View,
} from "react-native";

import { useRescheduleReminders } from "@/api/queries";
import { Button } from "@/components/button";
import { Chip } from "@/components/chip";
import { FieldLabel } from "@/components/field-label";
import { Icon } from "@/components/icon";
import { PickerField, WebPickerInput } from "@/components/picker-field";
import { ThemedText } from "@/components/themed-text";
import { ThemedView } from "@/components/themed-view";
import { Icons } from "@/constants/icons";
import { Brand, MaxContentWidth, Spacing } from "@/constants/theme";
import { useColorScheme } from "@/hooks/use-color-scheme";
import { usePreferences } from "@/hooks/use-preferences";
import {
  ensureNotificationSetup,
  getNotificationPermission,
  notificationsSupported,
  sendTestReminder,
  type NotificationPermission,
} from "@/lib/notifications";
import {
  ReminderLeadOptions,
  type Preferences,
  type ReminderTime,
  type ThemePreference,
} from "@/lib/preferences";
import { describeReminderSchedule, formatReminderTime } from "@/lib/reminders";
import { toast } from "@/lib/toast";

const RepoUrl = "https://github.com/kendurance/pantryscan-v1-native";
const OpenFoodFactsUrl = "https://openfoodfacts.org";

const ThemeOptions: { value: ThemePreference; label: string }[] = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

function leadDaysLabel(days: number): string {
  if (days === 0) return "On the day";
  return days === 1 ? "1 day" : `${days} days`;
}

export default function SettingsScreen() {
  return (
    <ThemedView style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.content}
        contentInsetAdjustmentBehavior="automatic"
      >
        <AppearanceSection />
        <RemindersSection />
        <PantrySection />
        <ScanningSection />
        <AboutSection />
      </ScrollView>
    </ThemedView>
  );
}

/** A headed group of settings on a card. */
function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <FieldLabel heading>{title}</FieldLabel>
      <ThemedView type="backgroundElement" style={styles.card}>
        {children}
      </ThemedView>
    </View>
  );
}

function AppearanceSection() {
  const { preferences, setPreference } = usePreferences();
  const scheme = useColorScheme();
  const selectedIndex = ThemeOptions.findIndex(
    (option) => option.value === preferences.theme,
  );

  return (
    <Section title="Appearance">
      <FieldLabel>Theme</FieldLabel>
      <SegmentedControl
        values={ThemeOptions.map((option) => option.label)}
        selectedIndex={selectedIndex}
        onChange={(event) =>
          setPreference(
            "theme",
            ThemeOptions[event.nativeEvent.selectedSegmentIndex].value,
          )
        }
        // Follows the app's theme rather than the system's, so the control
        // matches the screen when the theme is overridden.
        appearance={scheme === "dark" ? "dark" : "light"}
        accessibilityLabel="Theme"
      />
    </Section>
  );
}

function RemindersSection() {
  const { preferences, setPreference } = usePreferences();
  const reschedule = useRescheduleReminders();

  /** Saves a schedule change and moves every existing reminder to match. */
  const updateSchedule = <K extends "reminderLeadDays" | "reminderTime">(
    key: K,
    value: Preferences[K],
  ) => {
    setPreference(key, value);
    reschedule();
  };

  return (
    <Section title="Reminders">
      <View style={styles.field}>
        <FieldLabel>Remind me</FieldLabel>
        <View style={styles.chips}>
          {ReminderLeadOptions.map((days) => (
            <Chip
              key={days}
              label={leadDaysLabel(days)}
              accessibilityLabel={
                days === 0 ? "On the day it expires" : `${leadDaysLabel(days)} before`
              }
              selected={preferences.reminderLeadDays === days}
              onPress={() => {
                if (preferences.reminderLeadDays !== days) {
                  updateSchedule("reminderLeadDays", days);
                }
              }}
            />
          ))}
        </View>
      </View>

      <View style={styles.field}>
        <FieldLabel>At</FieldLabel>
        <ReminderTimeField
          value={preferences.reminderTime}
          onChange={(time) => updateSchedule("reminderTime", time)}
        />
      </View>

      <ThemedText type="small" themeColor="textSecondary">
        {describeReminderSchedule(preferences)}
      </ThemedText>

      <View style={styles.divider} />

      <NotificationStatus />
    </Section>
  );
}

function toInputTime({ hour, minute }: ReminderTime): string {
  return `${`${hour}`.padStart(2, "0")}:${`${minute}`.padStart(2, "0")}`;
}

function ReminderTimeField({
  value,
  onChange,
}: {
  value: ReminderTime;
  onChange: (value: ReminderTime) => void;
}) {
  const [isPicking, setIsPicking] = useState(false);

  if (Platform.OS === "web") {
    return (
      <View style={styles.row}>
        <WebPickerInput
          type="time"
          value={toInputTime(value)}
          ariaLabel="Reminder time"
          onChange={(next) => {
            const [hour, minute] = next.split(":").map(Number);
            // Clearing the input yields "", which is not a time to save.
            if (Number.isInteger(hour) && Number.isInteger(minute)) {
              onChange({ hour, minute });
            }
          }}
        />
      </View>
    );
  }

  return (
    <View style={styles.row}>
      <PickerField
        icon={Icons.clock}
        text={formatReminderTime(value)}
        placeholder="Set a time"
        onPress={() => setIsPicking(true)}
        accessibilityLabel={`Reminder time, ${formatReminderTime(value)}`}
        accessibilityHint="Opens a time picker"
      />
      {/* Like the date field: on Android the picker is a dialog that opens on
          mount, so it only exists while picking. */}
      {isPicking && (
        <DateTimePicker
          mode="time"
          value={new Date(2000, 0, 1, value.hour, value.minute)}
          onValueChange={(_event, date) => {
            setIsPicking(false);
            onChange({ hour: date.getHours(), minute: date.getMinutes() });
          }}
          onDismiss={() => setIsPicking(false)}
        />
      )}
    </View>
  );
}

/**
 * The notification permission, re-read whenever the app returns to the
 * foreground, so it updates after a trip to the system settings.
 */
function useNotificationPermission() {
  // Resolved synchronously when unsupported: there is nothing to ask.
  const [permission, setPermission] = useState<NotificationPermission | null>(
    notificationsSupported ? null : "unavailable",
  );

  const refresh = useCallback(() => {
    getNotificationPermission()
      .then(setPermission)
      .catch(() => setPermission("unavailable"));
  }, []);

  useEffect(() => {
    if (!notificationsSupported) return;
    refresh();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") refresh();
    });
    return () => subscription.remove();
  }, [refresh]);

  return { permission, refresh };
}

function NotificationStatus() {
  const { preferences } = usePreferences();
  const { permission, refresh } = useNotificationPermission();
  const [isSending, setIsSending] = useState(false);

  if (permission === "unavailable") {
    return (
      <View style={styles.field}>
        <StatusLine icon="off" text="Not available here" />
        <ThemedText type="small" themeColor="textSecondary">
          Reminders need the installed app. They don&apos;t work on the web or
          in Expo Go on Android.
        </ThemedText>
      </View>
    );
  }

  const sendTest = async () => {
    setIsSending(true);
    try {
      const sent = await sendTestReminder(preferences);
      if (sent) {
        toast.success("Test reminder on its way", "It should arrive in a few seconds.");
      } else {
        toast.error("Couldn't send a test reminder", "Notifications are turned off.");
      }
    } catch (error) {
      toast.error(
        "Couldn't send a test reminder",
        error instanceof Error ? error.message : undefined,
      );
    } finally {
      setIsSending(false);
      refresh();
    }
  };

  return (
    <View style={styles.field}>
      <View style={styles.statusRow}>
        {permission === null ? (
          <StatusLine icon="on" text="Checking…" muted />
        ) : permission === "granted" ? (
          <StatusLine icon="on" text="Notifications allowed" />
        ) : (
          <StatusLine icon="off" text="Notifications off" />
        )}

        {permission === "undetermined" && (
          <Button
            label="Allow"
            onPress={() => void ensureNotificationSetup().then(refresh)}
          />
        )}
        {permission === "denied" && (
          <Button
            label="Open settings"
            onPress={() => void Linking.openSettings()}
          />
        )}
      </View>

      <Button
        icon={Icons.send}
        label="Send a test reminder"
        loading={isSending}
        onPress={() => void sendTest()}
        style={styles.startAligned}
      />
    </View>
  );
}

function StatusLine({
  icon,
  text,
  muted,
}: {
  icon: "on" | "off";
  text: string;
  muted?: boolean;
}) {
  const color = muted ? "textSecondary" : icon === "on" ? "success" : "danger";
  return (
    <View style={styles.statusLine}>
      <Icon
        name={icon === "on" ? Icons.notifications : Icons.notificationsOff}
        themeColor={color}
      />
      <ThemedText type="smallBold" themeColor={color}>
        {text}
      </ThemedText>
    </View>
  );
}

function PantrySection() {
  const { preferences, setPreference } = usePreferences();

  return (
    <Section title="Pantry">
      <SwitchRow
        label="Undo after removing"
        description="Removed items can be brought back for a few seconds."
        value={preferences.undoRemove}
        onValueChange={(value) => setPreference("undoRemove", value)}
      />
    </Section>
  );
}

function ScanningSection() {
  const { preferences, setPreference } = usePreferences();

  return (
    <Section title="Scanning">
      <SwitchRow
        label="Beep on scan"
        value={preferences.scanSound}
        onValueChange={(value) => setPreference("scanSound", value)}
      />
      {/* No vibration motor to drive on the web. */}
      {Platform.OS !== "web" && (
        <SwitchRow
          label="Vibrate on scan"
          value={preferences.scanHaptics}
          onValueChange={(value) => setPreference("scanHaptics", value)}
        />
      )}
    </Section>
  );
}

/** A labelled on/off setting. The whole row is the switch's label. */
function SwitchRow({
  label,
  description,
  value,
  onValueChange,
}: {
  label: string;
  description?: string;
  value: boolean;
  onValueChange: (value: boolean) => void;
}) {
  return (
    <View style={styles.aboutRow}>
      <View style={styles.linkText}>
        <ThemedText type="small">{label}</ThemedText>
        {description && (
          <ThemedText type="small" themeColor="textSecondary">
            {description}
          </ThemedText>
        )}
      </View>
      <Switch
        value={value}
        onValueChange={onValueChange}
        accessibilityLabel={label}
        trackColor={{ true: Brand.green }}
      />
    </View>
  );
}

function AboutSection() {
  const version = Constants.expoConfig?.version ?? "unknown";

  return (
    <Section title="About">
      <View style={styles.aboutRow}>
        <ThemedText type="small">Version</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {version}
        </ThemedText>
      </View>
      <LinkRow
        label="Product data from Open Food Facts"
        detail="Shared under the Open Database License (ODbL)"
        url={OpenFoodFactsUrl}
      />
      <LinkRow label="Source code on GitHub" url={RepoUrl} />
    </Section>
  );
}

function LinkRow({
  label,
  detail,
  url,
}: {
  label: string;
  detail?: string;
  url: string;
}) {
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={label}
      accessibilityHint="Opens in your browser"
      onPress={() => void Linking.openURL(url)}
      style={({ pressed }) => [styles.aboutRow, pressed && styles.pressed]}
    >
      <View style={styles.linkText}>
        <ThemedText type="small">{label}</ThemedText>
        {detail && (
          <ThemedText type="small" themeColor="textSecondary">
            {detail}
          </ThemedText>
        )}
      </View>
      <Icon name={Icons.external} themeColor="textSecondary" />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    width: "100%",
    maxWidth: MaxContentWidth,
    alignSelf: "center",
    gap: Spacing.four,
    padding: Spacing.four,
    paddingBottom: Spacing.six,
  },
  section: {
    gap: Spacing.two,
  },
  card: {
    gap: Spacing.three,
    padding: Spacing.three,
    borderRadius: Spacing.three,
  },
  field: {
    gap: Spacing.two,
  },
  chips: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.two,
  },
  row: {
    flexDirection: "row",
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: "rgba(128,128,128,0.4)",
  },
  statusRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Spacing.two,
    minHeight: 44,
  },
  statusLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.two,
  },
  startAligned: {
    alignSelf: "flex-start",
  },
  aboutRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Spacing.three,
    minHeight: 44,
  },
  linkText: {
    flex: 1,
    gap: Spacing.half,
  },
  pressed: {
    opacity: 0.7,
  },
});
