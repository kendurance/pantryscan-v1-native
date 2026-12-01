import { Pressable, StyleSheet } from "react-native";

import { Icon, type IconName } from "./icon";
import { ThemedText } from "./themed-text";

import { Icons } from "@/constants/icons";
import { Spacing } from "@/constants/theme";
import { useColorScheme } from "@/hooks/use-color-scheme";
import { useTheme } from "@/hooks/use-theme";

/** Matches the minimum touch target used by `Button`. */
export const FieldHeight = 44;

/** Border for input-style fields: `textSecondary` at low opacity. */
function useFieldBorderColor() {
  return `${useTheme().textSecondary}66`;
}

type PickerFieldProps = {
  icon: IconName;
  /** The current value, or undefined to show the placeholder. */
  text: string | undefined;
  placeholder: string;
  onPress: () => void;
  accessibilityLabel: string;
  accessibilityHint: string;
};

/**
 * An input-style button that opens a native picker: leading icon, the value,
 * and a trailing chevron. Shared by the expiry date and reminder time fields so
 * they look and behave alike.
 */
export function PickerField({
  icon,
  text,
  placeholder,
  onPress,
  accessibilityLabel,
  accessibilityHint,
}: PickerFieldProps) {
  const borderColor = useFieldBorderColor();

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      style={({ pressed }) => [
        styles.field,
        { borderColor },
        pressed && styles.pressed,
      ]}
    >
      <Icon name={icon} themeColor="textSecondary" />
      <ThemedText
        type="small"
        themeColor={text ? "text" : "textSecondary"}
        style={styles.text}
      >
        {text ?? placeholder}
      </ThemedText>
      <Icon name={Icons.chevronDown} themeColor="textSecondary" />
    </Pressable>
  );
}

type WebPickerInputProps = {
  type: "date" | "time";
  value: string;
  onChange: (value: string) => void;
  ariaLabel: string;
  min?: string;
};

/**
 * Web fallback: `@expo/ui`'s `DateTimePicker` renders `null` on web, so a
 * native `<input>` is styled to match `PickerField`. Rendered through `any`
 * because React Native's JSX types don't include DOM intrinsics, though
 * react-native-web renders them fine.
 */
export function WebPickerInput({
  type,
  value,
  onChange,
  ariaLabel,
  min,
}: WebPickerInputProps) {
  const Input = "input" as unknown as React.ElementType;
  const theme = useTheme();
  const scheme = useColorScheme();
  const borderColor = useFieldBorderColor();

  return (
    <Input
      type={type}
      value={value}
      min={min}
      aria-label={ariaLabel}
      onChange={(event: { target: { value: string } }) =>
        onChange(event.target.value)
      }
      style={{
        font: "inherit",
        flex: 1,
        minWidth: 200,
        minHeight: FieldHeight,
        boxSizing: "border-box",
        paddingInline: Spacing.three,
        borderRadius: Spacing.two,
        border: `1px solid ${borderColor}`,
        // Transparent like the native field, so it takes the card's surface.
        // Text colour and `colorScheme` stay explicit: the browser draws the
        // value and picker itself, and in dark mode those default to
        // near-black, leaving black text on a black surface.
        background: "transparent",
        color: theme.text,
        colorScheme: scheme === "dark" ? "dark" : "light",
      }}
    />
  );
}

const styles = StyleSheet.create({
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
  text: {
    flex: 1,
  },
  pressed: {
    opacity: 0.7,
  },
});
