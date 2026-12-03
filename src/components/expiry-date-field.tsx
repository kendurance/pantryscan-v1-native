import { DateTimePicker } from "@expo/ui/community/datetime-picker";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { Platform, StyleSheet, View } from "react-native";

import { Button } from "./button";
import { FieldLabel } from "./field-label";
import { PickerField, WebPickerInput } from "./picker-field";
import { ThemedText } from "./themed-text";

import { Icons } from "@/constants/icons";
import { Spacing } from "@/constants/theme";
import { usePreferences } from "@/hooks/use-preferences";
import { getSmartDateSupport } from "@/lib/expiry-reader/capability";
import {
  newScanRequestId,
  takeScanOutcome,
} from "@/lib/expiry-reader/scan-requests";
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
 *
 * Smart date reading: when it is on and the phone supports it, a Scan button
 * opens the scan-date screen (`/scan-expiry`). This field is the only thing
 * that opens it, so the result comes back here and the callers never see the
 * difference: the screen stores its outcome under this field's request id
 * (`scan-requests.ts`), and the field takes it when its screen is focused
 * again, after the scan screen closes. A confirmed date goes to `onChange`;
 * "Adjust" opens the picker on the date that was read; "Pick manually" opens
 * the picker as the calendar button does.
 */
export function ExpiryDateField({
  value,
  onChange,
  helperText,
}: ExpiryDateFieldProps) {
  const [isPicking, setIsPicking] = useState(false);
  // The date the picker opens on, when it is not the current value: the
  // date that was read, for "Adjust".
  const [pickerStart, setPickerStart] = useState<string | null>(null);
  const { preferences } = usePreferences();
  const [support] = useState(() => getSmartDateSupport());
  const canScan =
    Platform.OS !== "web" && preferences.smartDateReading && support.supported;
  const requestIdRef = useRef<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      const requestId = requestIdRef.current;
      if (!requestId) return;
      const outcome = takeScanOutcome(requestId);
      if (!outcome) return;
      requestIdRef.current = null;
      switch (outcome.kind) {
        case "date":
          onChange(outcome.date);
          break;
        case "adjust":
          setPickerStart(outcome.date);
          setIsPicking(true);
          break;
        case "pick":
          setPickerStart(null);
          setIsPicking(true);
          break;
      }
    }, [onChange]),
  );

  const openScanner = () => {
    const requestId = newScanRequestId();
    requestIdRef.current = requestId;
    router.push({ pathname: "/scan-expiry", params: { requestId } });
  };

  const closePicker = () => {
    setIsPicking(false);
    setPickerStart(null);
  };

  const pickerValue = pickerStart ?? value;
  // A date read from a label may already be past (D11); the picker must be
  // able to show it, so its floor drops to that date.
  const pickerMinimum =
    pickerStart && fromIsoDate(pickerStart) < startOfToday()
      ? fromIsoDate(pickerStart)
      : startOfToday();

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
            onPress={() => {
              setPickerStart(null);
              setIsPicking(true);
            }}
            accessibilityLabel={
              value ? `Expires on ${formatForDisplay(value)}` : "Set a date"
            }
            accessibilityHint="Opens a date picker"
          />
        )}

        {canScan && (
          <Button
            iconOnly
            icon={Icons.camera}
            accessibilityLabel="Scan date"
            accessibilityHint="Reads the expiry date from a photo of the label"
            onPress={openScanner}
            style={styles.iconButton}
          />
        )}

        {value && (
          // Icon only: with the Scan button beside it, a text label left
          // the row too tight on a phone.
          <Button
            variant="ghost"
            iconOnly
            icon={Icons.clear}
            accessibilityLabel="Clear expiry date"
            onPress={() => onChange(undefined)}
            style={styles.iconButton}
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
          value={pickerValue ? fromIsoDate(pickerValue) : startOfToday()}
          minimumDate={pickerMinimum}
          onValueChange={(_event, date) => {
            closePicker();
            onChange(toIsoDate(date));
          }}
          onDismiss={closePicker}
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
  iconButton: {
    paddingHorizontal: Spacing.three,
  },
});
