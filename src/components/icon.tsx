import { SymbolView, type SymbolViewProps } from "expo-symbols";
import type { StyleProp, ViewStyle } from "react-native";

import type { ThemeColor } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";

type PlatformSymbolNames = Exclude<SymbolViewProps["name"], string>;

/**
 * An SF Symbol for iOS plus a Material Symbol for Android. Web reuses the
 * Android name, since `expo-symbols` draws Material Symbols there too.
 */
export type IconName = {
  ios: NonNullable<PlatformSymbolNames["ios"]>;
  android: NonNullable<PlatformSymbolNames["android"]>;
};

type IconProps = {
  name: IconName;
  size?: number;
  themeColor?: ThemeColor;
  style?: StyleProp<ViewStyle>;
};

/**
 * A theme-aware symbol. Decorative by default: the control it sits in carries
 * the accessible label, so screen readers do not announce the icon twice.
 */
export function Icon({ name, size = 20, themeColor = "text", style }: IconProps) {
  const theme = useTheme();

  return (
    <SymbolView
      name={{ ios: name.ios, android: name.android, web: name.android }}
      size={size}
      tintColor={theme[themeColor]}
      style={[{ width: size, height: size }, style]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    />
  );
}
