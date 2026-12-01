import { Pressable, StyleSheet, Text } from "react-native";
import {
  BaseToast,
  type ToastConfig,
  type ToastConfigParams,
} from "react-native-toast-message";

import { Brand, Spacing } from "@/constants/theme";

export type UndoToastProps = { onUndo: () => void };

/**
 * A toast with an Undo button. Drawn with the library's `BaseToast` so it
 * matches the built-in success, error and info toasts.
 */
function UndoToast({ text1, text2, hide, props }: ToastConfigParams<UndoToastProps>) {
  return (
    <BaseToast
      text1={text1}
      text2={text2}
      style={styles.toast}
      text1Style={styles.text1}
      renderTrailingIcon={() => (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Undo: ${text1 ?? "last action"}`}
          onPress={() => {
            props.onUndo();
            hide();
          }}
          hitSlop={8}
          style={({ pressed }) => [styles.undo, pressed && styles.pressed]}
        >
          <Text style={styles.undoText}>Undo</Text>
        </Pressable>
      )}
    />
  );
}

/** Custom toast types, merged with the library's defaults. */
export const toastConfig: ToastConfig = {
  undo: (params) => <UndoToast {...params} />,
};

const styles = StyleSheet.create({
  toast: {
    borderLeftColor: Brand.green,
  },
  text1: {
    fontSize: 15,
  },
  undo: {
    alignSelf: "center",
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: Spacing.three,
  },
  undoText: {
    color: Brand.green,
    fontSize: 15,
    fontWeight: 700,
  },
  pressed: {
    opacity: 0.6,
  },
});
