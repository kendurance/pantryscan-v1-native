import { Button } from "./button";

/**
 * The Labs screens' action button. A thin preset over `Button` so every lab
 * gets the shared touch target, pressed and disabled states.
 */
export function LabButton({
  label,
  onPress,
  disabled = false,
  emphasis = "normal",
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  emphasis?: "normal" | "strong";
}) {
  return (
    <Button
      variant={emphasis === "strong" ? "primary" : "secondary"}
      label={label}
      onPress={onPress}
      disabled={disabled}
    />
  );
}
