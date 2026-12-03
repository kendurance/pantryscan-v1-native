import type { ConfirmOptions } from "./confirm";

/**
 * Web version of `confirm`. react-native-web implements `Alert.alert` as a
 * no-op, so the browser's own dialog is used instead. It has fixed OK and
 * Cancel buttons, so `confirmLabel`, `cancelLabel`, and `destructive` cannot
 * be shown here.
 */
export function confirm({ title, message }: ConfirmOptions): Promise<boolean> {
  const text = message ? `${title}\n\n${message}` : title;
  return Promise.resolve(window.confirm(text));
}
