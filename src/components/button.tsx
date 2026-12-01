import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from "react-native";

import { Icon, type IconName } from "./icon";
import { ThemedText } from "./themed-text";

import { Spacing, type ThemeColor } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "destructive";

type BaseProps = Omit<PressableProps, "children" | "style"> & {
  variant?: ButtonVariant;
  /** Shows a spinner in place of the icon and blocks presses. */
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
};

/**
 * An icon-only button has no visible text, so the type requires an
 * `accessibilityLabel`; without one a screen reader would announce only
 * "button".
 */
export type ButtonProps = BaseProps &
  (
    | { label: string; icon?: IconName; iconOnly?: false }
    | {
        iconOnly: true;
        icon: IconName;
        accessibilityLabel: string;
        label?: never;
      }
  );

const VariantColors: Record<
  ButtonVariant,
  { fill: ThemeColor | null; content: ThemeColor }
> = {
  primary: { fill: "accent", content: "onAccent" },
  secondary: { fill: "backgroundSelected", content: "text" },
  ghost: { fill: null, content: "text" },
  destructive: { fill: null, content: "danger" },
};

/** Minimum touch target: 44pt on iOS, close enough to Android's 48dp. */
const MinTarget = 44;

export function Button({
  variant = "secondary",
  label,
  icon,
  iconOnly,
  loading,
  disabled,
  style,
  ...rest
}: ButtonProps) {
  const theme = useTheme();
  const colors = VariantColors[variant];
  const isDisabled = !!disabled || !!loading;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled, busy: !!loading }}
      disabled={isDisabled}
      style={({ pressed }) => [
        styles.base,
        iconOnly ? styles.iconOnly : styles.withLabel,
        colors.fill && { backgroundColor: theme[colors.fill] },
        pressed && styles.pressed,
        disabled && styles.disabled,
        style,
      ]}
      {...rest}
    >
      {loading ? (
        <ActivityIndicator size="small" color={theme[colors.content]} />
      ) : (
        icon && <Icon name={icon} themeColor={colors.content} />
      )}
      {!iconOnly && (
        <ThemedText type="smallBold" themeColor={colors.content}>
          {label}
        </ThemedText>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: MinTarget,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: Spacing.two,
    borderRadius: Spacing.three,
  },
  withLabel: {
    paddingHorizontal: Spacing.four,
  },
  iconOnly: {
    minWidth: MinTarget,
  },
  pressed: {
    opacity: 0.7,
  },
  disabled: {
    opacity: 0.4,
  },
});
