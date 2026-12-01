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
  children,
}: ChipProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => pressed && styles.pressed}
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
});
