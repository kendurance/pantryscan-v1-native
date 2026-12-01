import { DateTimePicker } from "@expo/ui/community/datetime-picker";
import { useState } from "react";
import { Platform, Pressable, StyleSheet, View } from "react-native";

import { Button } from "./button";
import { FieldLabel } from "./field-label";
import { Icon } from "./icon";
import { ThemedText } from "./themed-text";

import { Icons } from "@/constants/icons";
import { Spacing } from "@/constants/theme";
import { useColorScheme } from "@/hooks/use-color-scheme";
import { useTheme } from "@/hooks/use-theme";
import { fromIsoDate, startOfToday, toIsoDate } from "@/lib/iso-date";

function formatForDisplay(iso: string): string {
  return fromIsoDate(iso).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

/** Matches the minimum touch target used by `Button`. */
const FieldHeight = 44;

type ExpiryDateFieldProps = {
  /** Selected expiry as YYYY-MM-DD, or undefined when none is set. */
  value: string | undefined;
  onChange: (value: string | undefined) => void;
  /** Optional line under the field, such as when the reminder will fire. */
  helperText?: string;
};

/**
 * Picks an expiry date.
 *
 * `@expo/ui`'s `DateTimePicker` renders `null` on web, so web gets a native
 * `<input type="date">` instead. On Android the picker is a dialog that opens
 * as soon as it mounts, which is why it is only rendered while picking.
 *
 * The container is a plain transparent `View`, not a `ThemedView`: it sits
 * inside cards, and a themed background would paint a white (or black) slab
 * over the card's own surface.
 */
export function ExpiryDateField({
  value,
  onChange,
  helperText,
}: ExpiryDateFieldProps) {
  const [isPicking, setIsPicking] = useState(false);
  const theme = useTheme();
  const fieldBorder = { borderColor: `${theme.textSecondary}66` };

  return (
    <View style={styles.container}>
      <FieldLabel>Expires on</FieldLabel>

      <View style={styles.row}>
        {Platform.OS === "web" ? (
          <WebDateInput value={value} onChange={onChange} />
        ) : (
          <Pressable
            onPress={() => setIsPicking(true)}
            accessibilityRole="button"
            accessibilityLabel={
              value ? `Expires on ${formatForDisplay(value)}` : "Set a date"
            }
            accessibilityHint="Opens a date picker"
            style={({ pressed }) => [
              styles.field,
              fieldBorder,
              pressed && styles.pressed,
            ]}
          >
            <Icon name={Icons.calendar} themeColor="textSecondary" />
            <ThemedText
              type="small"
              themeColor={value ? "text" : "textSecondary"}
              style={styles.fieldText}
            >
              {value ? formatForDisplay(value) : "Set a date"}
            </ThemedText>
            <Icon name={Icons.chevronDown} themeColor="textSecondary" />
          </Pressable>
        )}

        {value && (
          <Button
            variant="ghost"
            icon={Icons.clear}
            label="Clear"
            accessibilityLabel="Clear expiry date"
            onPress={() => onChange(undefined)}
            style={styles.clear}
          />
        )}
      </View>

      {helperText && (
        <ThemedText type="small" themeColor="textSecondary">
          {helperText}
        </ThemedText>
      )}

      {isPicking && Platform.OS !== "web" && (
        <DateTimePicker
          mode="date"
          value={value ? fromIsoDate(value) : startOfToday()}
          minimumDate={startOfToday()}
          onValueChange={(_event, date) => {
            setIsPicking(false);
            onChange(toIsoDate(date));
          }}
          onDismiss={() => setIsPicking(false)}
        />
      )}
    </View>
  );
}

/**
 * Web fallback. Rendered through `any` because React Native's JSX types don't
 * include DOM intrinsics, though react-native-web renders them fine.
 */
function WebDateInput({
  value,
  onChange,
}: Pick<ExpiryDateFieldProps, "value" | "onChange">) {
  const Input = "input" as unknown as React.ElementType;
  const theme = useTheme();
  const scheme = useColorScheme();

  return (
    <Input
      type="date"
      value={value ?? ""}
      min={toIsoDate(startOfToday())}
      aria-label="Expiry date"
      onChange={(event: { target: { value: string } }) =>
        onChange(event.target.value || undefined)
      }
      style={{
        font: "inherit",
        flex: 1,
        minWidth: 200,
        minHeight: FieldHeight,
        boxSizing: "border-box",
        paddingInline: Spacing.three,
        borderRadius: Spacing.two,
        border: `1px solid ${theme.textSecondary}66`,
        // Transparent like the native field, so it takes the card's surface.
        // Text colour and `colorScheme` stay explicit: the browser draws the
        // date text and calendar picker itself, and in dark mode those default
        // to near-black, leaving black text on a black surface.
        background: "transparent",
        color: theme.text,
        colorScheme: scheme === "dark" ? "dark" : "light",
      }}
    />
  );
}

const styles = StyleSheet.create({
  container: {
    gap: Spacing.two,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.two,
  },
  field: {
    flex: 1,
    minWidth: 200,
    minHeight: FieldHeight,
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
    borderWidth: 1,
    borderRadius: Spacing.two,
  },
  fieldText: {
    flex: 1,
  },
  clear: {
    paddingHorizontal: Spacing.three,
  },
  pressed: {
    opacity: 0.7,
  },
});
