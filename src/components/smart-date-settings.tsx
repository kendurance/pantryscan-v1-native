import { useNetInfo } from "@react-native-community/netinfo";
import { useState } from "react";
import { Platform, StyleSheet, View } from "react-native";

import { Button } from "./button";
import { formatBytes } from "./scan-expiry/format";
import { Section, SwitchRow } from "./settings-rows";
import { ThemedText } from "./themed-text";

import { Spacing } from "@/constants/theme";
import { usePreferences } from "@/hooks/use-preferences";
import { useSmartDateModel } from "@/hooks/use-smart-date-model";
import {
  getSmartDateSupport,
  type UnsupportedReason,
} from "@/lib/expiry-reader/capability";
import { getHealth } from "@/lib/expiry-reader/health";
import type { ModelStatus } from "@/lib/expiry-reader/model-store";
import {
  runModelTest,
  type ModelTestResult,
} from "@/lib/expiry-reader/model-test";
import { SmartDateModel } from "@/lib/expiry-reader/models";
import { shouldSuggestChange } from "@/lib/expiry-reader/sentinel";
import { confirm } from "@/lib/confirm";
import { toast } from "@/lib/toast";

const Title = "Smart date reading";

const UnsupportedText: Record<UnsupportedReason, string> = {
  platform: "It needs the Android or iOS app.",
  "os-version": "It needs Android 13 or iOS 17, or newer.",
  cpu: "It needs a 64-bit ARM processor.",
  memory: "This phone doesn't have enough memory for it.",
};

/**
 * The Smart date reading section of Settings (Phase 5): the on/off switch,
 * the model's status with a Download button, "Test on this phone", timings,
 * and storage. Hidden on the web (D9); on a phone that cannot run it, only says
 * why.
 */
export function SmartDateSettings() {
  const [support] = useState(() => getSmartDateSupport());
  if (Platform.OS === "web") return null;
  if (!support.supported) {
    return (
      <Section title={Title}>
        <ThemedText type="small">Not supported on this phone</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {support.reason ? UnsupportedText[support.reason] : ""}
        </ThemedText>
      </Section>
    );
  }
  return <SupportedSettings />;
}

function SupportedSettings() {
  const { preferences, setPreference } = usePreferences();
  const models = useSmartDateModel();
  const network = useNetInfo();
  const [testing, setTesting] = useState(false);
  const [test, setTest] = useState<ModelTestResult | null>(null);

  const { status } = models;
  const health = getHealth();
  const downloading = status.kind === "downloading";

  const toggle = async (on: boolean) => {
    setPreference("smartDateReading", on);
    if (on) return;
    if (downloading) await models.cancelDownload();
    if (status.kind !== "ready") return;
    const remove = await confirm({
      title: `Also delete the downloaded model (${formatBytes(status.bytes)})?`,
      message: "You can download it again if you turn this back on.",
      confirmLabel: "Delete",
      cancelLabel: "Keep",
      destructive: true,
    });
    if (remove) await models.deleteModel();
  };

  const testModel = async () => {
    setTesting(true);
    try {
      setTest(await runModelTest());
    } finally {
      setTesting(false);
    }
  };

  // The model is not on disk (deleted, or never downloaded): get it here
  // instead of waiting for the first scan. Asks first (D2).
  const download = async () => {
    const size = await models.getDownloadSize();
    const agreed = await confirm({
      title: "Download the model?",
      message:
        `This downloads ${size === null ? SmartDateModel.sizeLabel : formatBytes(size)}` +
        (network.type === "cellular" ? " over mobile data" : "") +
        ". It runs entirely on your phone.",
      confirmLabel: "Download",
    });
    if (!agreed) return;
    const space = await models.checkSpace();
    if (!space.ok) {
      toast.error(
        "Not enough space",
        `It needs ${formatBytes(space.neededBytes)} free.`,
      );
      return;
    }
    const outcome = await models.download();
    if (outcome.kind === "failed") {
      toast.error("Download failed", "Check your connection and try again.");
    }
  };

  const deleteAll = async () => {
    const agreed = await confirm({
      title: "Delete all models?",
      message: `This frees ${formatBytes(models.totalBytesOnDisk)}. Smart date reading stays on and asks to download again next time.`,
      confirmLabel: "Delete",
      destructive: true,
    });
    if (agreed) await models.deleteAll();
  };

  return (
    <Section title={Title}>
      <SwitchRow
        label="Read dates from photos"
        description="Reads the expiry date from a photo of the label. Runs entirely on your phone."
        value={preferences.smartDateReading}
        onValueChange={(on) => void toggle(on)}
      />

      {preferences.smartDateReading && (
        <>
          <View style={styles.field}>
            <ThemedText type="small" themeColor="textSecondary">
              {`Model: ${statusText(status)}`}
            </ThemedText>
            {status.kind === "not-downloaded" && (
              <Button
                variant="primary"
                label="Download model"
                disabled={testing}
                onPress={() => void download()}
                style={styles.startAligned}
              />
            )}
            {downloading && (
              <Button
                label="Cancel download"
                onPress={() => void models.cancelDownload()}
                style={styles.startAligned}
              />
            )}
          </View>

          <View style={styles.field}>
            <Button
              label={testing ? "Testing…" : "Test on this phone"}
              loading={testing}
              disabled={status.kind !== "ready" || testing}
              onPress={() => void testModel()}
              style={styles.startAligned}
            />
            <ThemedText type="small" themeColor="textSecondary">
              {test
                ? testText(test.ms, test.ok, test.slow)
                : health.testRun
                  ? `Last test: ${testText(health.testRun.ms, health.testRun.ok, false)}`
                  : status.kind === "ready"
                    ? "Reads a sample label and times it."
                    : "Download the model to test it."}
            </ThemedText>
            {health.lastReadMs !== null && (
              <ThemedText type="small" themeColor="textSecondary">
                {`Last scan: loaded in ${seconds(health.lastLoadMs)}, read in ${seconds(health.lastReadMs)}.`}
              </ThemedText>
            )}
            {shouldSuggestChange() && (
              <ThemedText type="small" themeColor="warning">
                Reading has been slow on this phone. You may prefer to turn this
                off.
              </ThemedText>
            )}
          </View>
        </>
      )}

      {models.totalBytesOnDisk > 0 && (
        <View style={styles.storageRow}>
          <ThemedText type="small" style={styles.grow}>
            {`AI models are using ${formatBytes(models.totalBytesOnDisk)}`}
          </ThemedText>
          <Button
            variant="destructive"
            label="Delete all models"
            disabled={testing}
            onPress={() => void deleteAll()}
          />
        </View>
      )}
    </Section>
  );
}

function statusText(status: ModelStatus): string {
  switch (status.kind) {
    case "checking":
      return "Checking…";
    case "not-downloaded":
      return "Not downloaded";
    case "downloading":
      return `Downloading ${Math.round(status.progress * 100)}%`;
    case "ready":
      return `Ready (${formatBytes(status.bytes)})`;
  }
}

function testText(ms: number, ok: boolean, slow: boolean): string {
  const time = `Read in ${seconds(ms)}`;
  if (!ok) return `${time}, but it didn't read the sample's date right.`;
  return slow ? `${time}. That's slow for this phone.` : `${time}.`;
}

function seconds(ms: number | null): string {
  return ms === null ? "?" : `${(ms / 1000).toFixed(1)} s`;
}

const styles = StyleSheet.create({
  field: {
    gap: Spacing.two,
  },
  startAligned: {
    alignSelf: "flex-start",
  },
  storageRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.three,
  },
  grow: {
    flex: 1,
  },
});
