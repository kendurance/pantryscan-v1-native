import { Alert } from "react-native";

export type ConfirmOptions = {
  title: string;
  message?: string;
  /** Text for the button that goes ahead, such as "Remove". */
  confirmLabel: string;
  /** Text for the button that declines. Defaults to "Cancel". */
  cancelLabel?: string;
  /** Styles the confirm button as destructive (red on iOS). */
  destructive?: boolean;
};

/**
 * Asks the user to confirm an action, resolving `true` only when they tap the
 * confirm button. Cancelling, tapping outside the dialog, or pressing Android's
 * back button all resolve `false`.
 *
 * See `confirm.web.ts` for web, where `Alert.alert` does nothing.
 */
export function confirm({
  title,
  message,
  confirmLabel,
  cancelLabel = "Cancel",
  destructive,
}: ConfirmOptions): Promise<boolean> {
  return new Promise((resolve) => {
    Alert.alert(
      title,
      message,
      [
        { text: cancelLabel, style: "cancel", onPress: () => resolve(false) },
        {
          text: confirmLabel,
          style: destructive ? "destructive" : "default",
          onPress: () => resolve(true),
        },
      ],
      // Android only: dismissing without a button press fires `onDismiss`
      // rather than the cancel button's handler.
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}
