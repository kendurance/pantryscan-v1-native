import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from "expo-router";
import { StatusBar } from "expo-status-bar";
import * as SplashScreen from "expo-splash-screen";
import { StyleSheet } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import Toast from "react-native-toast-message";

import { AnimatedSplashOverlay } from "@/components/animated-icon";
import { toastConfig } from "@/components/undo-toast";
import { PantryDatabaseProvider } from "@/db/pantry-database-provider";
import { useColorScheme } from "@/hooks/use-color-scheme";
import { useSmartDateNotice } from "@/hooks/use-smart-date-notice";
import { initOnDeviceAi } from "@/lib/on-device-ai";
import { initPreferences } from "@/lib/preferences";
import { persister, PersistMaxAge, queryClient } from "@/lib/query-client";
import { useAppStateFocusManager } from "@/lib/query-native-adapters";

SplashScreen.preventAutoHideAsync();

// Before the first render, so the saved theme applies from the first frame.
initPreferences();

// Before any model can download, so the library's download telemetry is off.
initOnDeviceAi();

export default function RootLayout() {
  const colorScheme = useColorScheme();
  useAppStateFocusManager();
  useSmartDateNotice();

  return (
    // Required at the root for any gesture-handler gesture, such as swiping a
    // pantry row to remove it.
    <GestureHandlerRootView style={styles.root}>
      <PersistQueryClientProvider
        client={queryClient}
        persistOptions={{ persister, maxAge: PersistMaxAge }}
      >
        {/* At the root rather than scoped to the tab group: /product/[barcode]
          writes to the pantry too, and it renders outside (tabs). */}
        <PantryDatabaseProvider>
          <ThemeProvider
            value={colorScheme === "dark" ? DarkTheme : DefaultTheme}
          >
            <AnimatedSplashOverlay />
            {/* The theme override does not reach the status bar by itself:
              with the phone in dark mode and the app set to Light, Android
              kept white icons on the light header. */}
            <StatusBar style={colorScheme === "dark" ? "light" : "dark"} />
            <Stack>
              <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
              <Stack.Screen name="labs" options={{ headerShown: false }} />
              <Stack.Screen name="settings" options={{ title: "Settings" }} />
              <Stack.Screen
                name="scan-expiry"
                options={{ title: "Scan date", presentation: "modal" }}
              />
            </Stack>
            {/* Rendered last so toasts sit above every screen in the stack. */}
            <Toast config={toastConfig} />
          </ThemeProvider>
        </PantryDatabaseProvider>
      </PersistQueryClientProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
});
