import { type ReactNode } from "react";
import { Pressable, StyleSheet } from "react-native";

import { ThemedText } from "./themed-text";
import { ThemedView } from "./themed-view";

import { Spacing } from "@/constants/theme";

type ChipProps = {
  label: string;
  selected: boolean;
  onPress: () => void;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  /** Dimmed and not pressable, such as an option this phone cannot use. */
  disabled?: boolean;
  /** Extra content after the label, such as a sort direction arrow. */
  children?: ReactNode;
};

/**
 * A compact selectable pill, for picking one option from a short list. Drawn
 * 36pt tall to keep rows of them compact; the hit slop brings the touch target
 * up to 44pt.
 */
export function Chip({
  label,
  selected,
  onPress,
  accessibilityLabel,
  accessibilityHint,
  disabled = false,
  children,
}: ChipProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected, disabled }}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      onPress={onPress}
      disabled={disabled}
      hitSlop={4}
      style={({ pressed }) => [
        pressed && styles.pressed,
        disabled && styles.disabled,
      ]}
    >
      <ThemedView
        type={selected ? "backgroundSelected" : "backgroundElement"}
        style={styles.chip}
      >
        <ThemedText
          type={selected ? "smallBold" : "small"}
          themeColor={selected ? "text" : "textSecondary"}
        >
          {label}
        </ThemedText>
        {children}
      </ThemedView>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.one,
    minHeight: 36,
    paddingHorizontal: Spacing.three - Spacing.one,
    borderRadius: Spacing.three,
  },
  pressed: {
    opacity: 0.7,
  },
  disabled: {
    opacity: 0.4,
  },
});
