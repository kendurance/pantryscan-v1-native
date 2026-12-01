import { StyleSheet, type TextProps } from "react-native";

import { ThemedText } from "./themed-text";

type FieldLabelProps = TextProps & {
  children: string;
  /** Announce as a heading, for section titles rather than a single field. */
  heading?: boolean;
};

/** A small, spaced-out uppercase label above a field or a settings section. */
export function FieldLabel({ heading, style, ...rest }: FieldLabelProps) {
  return (
    <ThemedText
      type="small"
      themeColor="textSecondary"
      accessibilityRole={heading ? "header" : undefined}
      style={[styles.label, style]}
      {...rest}
    />
  );
}

const styles = StyleSheet.create({
  label: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: 600,
    letterSpacing: 0.8,
    textTransform: "uppercase",
  },
});
