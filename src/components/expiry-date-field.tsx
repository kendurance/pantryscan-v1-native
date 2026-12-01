import { DateTimePicker } from "@expo/ui/community/datetime-picker";
import { useState } from "react";
import { Platform, StyleSheet, View } from "react-native";

import { Button } from "./button";
import { FieldLabel } from "./field-label";
import { PickerField, WebPickerInput } from "./picker-field";
import { ThemedText } from "./themed-text";

import { Icons } from "@/constants/icons";
import { Spacing } from "@/constants/theme";
import { fromIsoDate, startOfToday, toIsoDate } from "@/lib/iso-date";

function formatForDisplay(iso: string): string {
  return fromIsoDate(iso).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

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
 * On Android the picker is a dialog that opens as soon as it mounts, which is
 * why it is only rendered while picking.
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

  return (
    <View style={styles.container}>
      <FieldLabel>Expires on</FieldLabel>

      <View style={styles.row}>
        {Platform.OS === "web" ? (
          <WebPickerInput
            type="date"
            value={value ?? ""}
            min={toIsoDate(startOfToday())}
            ariaLabel="Expiry date"
            onChange={(next) => onChange(next || undefined)}
          />
        ) : (
          <PickerField
            icon={Icons.calendar}
            text={value ? formatForDisplay(value) : undefined}
            placeholder="Set a date"
            onPress={() => setIsPicking(true)}
            accessibilityLabel={
              value ? `Expires on ${formatForDisplay(value)}` : "Set a date"
            }
            accessibilityHint="Opens a date picker"
          />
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

const styles = StyleSheet.create({
  container: {
    gap: Spacing.two,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.two,
  },
  clear: {
    paddingHorizontal: Spacing.three,
  },
});
