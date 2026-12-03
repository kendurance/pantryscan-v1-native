/**
 * Global Jest setup.
 *
 * Every themed component reads preferences (through `useColorScheme`), and the
 * real store is backed by `expo-sqlite`, whose native module does not exist
 * under Jest. An in-memory map stands in for it.
 */
jest.mock("@/lib/preferences-storage", () => {
  const values = new Map<string, string>();
  return {
    preferencesStorage: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => {
        values.set(key, value);
      },
      /** Test-only: start from an empty store. */
      clear: () => values.clear(),
    },
  };
});

/**
 * `ReanimatedSwipeable` needs Reanimated's native worklets runtime, which Jest
 * does not have. Swiping is a device-only interaction anyway, so rows render
 * as plain children here, with the methods a parent may call stubbed.
 */
jest.mock("react-native-gesture-handler/ReanimatedSwipeable", () => {
  const { forwardRef, useImperativeHandle } = jest.requireActual("react");
  const Swipeable = forwardRef(
    ({ children }: { children: unknown }, ref: unknown) => {
      useImperativeHandle(ref, () => ({
        close: () => {},
        openLeft: () => {},
        openRight: () => {},
        reset: () => {},
      }));
      return children;
    },
  );
  return { __esModule: true, default: Swipeable };
});

/**
 * react-native-executorch is a native (C++/JSI) library that cannot load under
 * Jest. Its model registry even touches native code at import time. Tests get
 * a stand-in: telemetry is a no-op, the registry holds placeholder configs, and
 * downloading or loading a model fails. Tests that exercise reading mock
 * `readExpiryDate` instead (Phase 1), not this.
 */
jest.mock("react-native-executorch", () => {
  const model = { modelPath: "", tokenizerPath: "", tokenizerConfigPath: "" };
  const variants = {
    DEFAULT: model,
    XNNPACK_8DA4W: model,
    VULKAN_8DA4W: model,
  };
  return {
    setTelemetryEnabled: jest.fn(),
    models: { llm: { LFM2_5_VL_450M: variants, LFM2_5_VL_1_6B: variants } },
    download: jest.fn(() => Promise.reject(new Error("No models under Jest"))),
    createLLMChatSession: jest.fn(() =>
      Promise.reject(new Error("No models under Jest")),
    ),
    isRnExecuTorchError: jest.fn(() => false),
  };
});
