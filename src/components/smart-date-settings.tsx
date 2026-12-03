import { useNetInfo } from "@react-native-community/netinfo";
import { useState } from "react";
import { Platform, StyleSheet, View } from "react-native";

import { Button } from "./button";
import { Chip } from "./chip";
import { FieldLabel } from "./field-label";
import { formatBytes } from "./scan-expiry/format";
import { Section, SwitchRow } from "./settings-rows";
import { ThemedText } from "./themed-text";

import { Spacing } from "@/constants/theme";
import { usePreferences } from "@/hooks/use-preferences";
import { useSmartDateModels } from "@/hooks/use-smart-date-models";
import {
  getSmartDateSupport,
  type SmartDateSupport,
  type UnsupportedReason,
} from "@/lib/expiry-reader/capability";
import { getHealth } from "@/lib/expiry-reader/health";
import type { ModelStatus } from "@/lib/expiry-reader/model-store";
import {
  runModelTest,
  type ModelTestResult,
} from "@/lib/expiry-reader/model-test";
import { SmartDateModels } from "@/lib/expiry-reader/models";
import { shouldSuggestChange } from "@/lib/expiry-reader/sentinel";
import type { SmartDateModelId } from "@/lib/expiry-reader/types";
import { confirm } from "@/lib/confirm";
import { toast } from "@/lib/toast";

const Title = "Smart date reading";
const ModelIds = Object.keys(SmartDateModels) as SmartDateModelId[];

const UnsupportedText: Record<UnsupportedReason, string> = {
  platform: "It needs the Android or iOS app.",
  "os-version": "It needs Android 13 or iOS 17, or newer.",
  cpu: "It needs a 64-bit ARM processor.",
  memory: "This phone doesn't have enough memory for it.",
};

/**
 * The Smart date reading section of Settings (Phase 5): the on/off switch,
 * the model choice with each model's status, the switch between models (D3:
 * download, test, then keep or go back), "Test on this phone", timings, and
 * storage. Hidden on the web (D9); on a phone that cannot run it, only says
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
  return <SupportedSettings support={support} />;
}

type Step = "switching" | "testing" | null;

function SupportedSettings({ support }: { support: SmartDateSupport }) {
  const { preferences, setPreference } = usePreferences();
  const models = useSmartDateModels();
  const network = useNetInfo();
  const [step, setStep] = useState<Step>(null);
  const [test, setTest] = useState<
    (ModelTestResult & { modelId: SmartDateModelId }) | null
  >(null);

  const current = preferences.smartDateModel;
  const currentStatus = models.statuses[current];
  const pending = models.pendingSwitch;
  const health = getHealth();
  const downloadingId = ModelIds.find(
    (id) => models.statuses[id].kind === "downloading",
  );

  const toggle = async (on: boolean) => {
    setPreference("smartDateReading", on);
    if (on) return;
    if (downloadingId) await models.cancelDownload(downloadingId);
    if (currentStatus.kind !== "ready") return;
    const remove = await confirm({
      title: `Also delete the downloaded model (${formatBytes(currentStatus.bytes)})?`,
      message: "You can download it again if you turn this back on.",
      confirmLabel: "Delete",
      cancelLabel: "Keep",
      destructive: true,
    });
    if (remove) await models.deleteModel(current);
  };

  const testModel = async (modelId: SmartDateModelId) => {
    setStep("testing");
    try {
      const result = await runModelTest(modelId);
      setTest({ ...result, modelId });
      return result;
    } finally {
      setStep(null);
    }
  };

  // D3: download next to the current model, test, then keep or go back.
  const choose = async (to: SmartDateModelId) => {
    if (to === current || step || downloadingId) return;
    const size = await models.getDownloadSize(to);
    const agreed = await confirm({
      title: `Switch to ${SmartDateModels[to].name}?`,
      message:
        `This downloads ${size === null ? SmartDateModels[to].sizeLabel : formatBytes(size)}` +
        (network.type === "cellular" ? " over mobile data" : "") +
        `. ${SmartDateModels[current].name} stays until the new model is ready.`,
      confirmLabel: "Download",
    });
    if (!agreed) return;

    setStep("switching");
    const outcome = await models.beginSwitch(to);
    setStep(null);
    switch (outcome.kind) {
      case "downloaded":
        break;
      case "no-space":
        toast.error(
          "Not enough space",
          `It needs ${formatBytes(outcome.neededBytes)} free.`,
        );
        return;
      case "failed":
        toast.error("Download failed", "Nothing was changed.");
        return;
      default:
        return;
    }

    // Enhanced is the heavy one: try it on this phone before keeping it.
    if (to === "enhanced") {
      const result = await testModel(to);
      if (result.slow) return; // The decision panel asks.
    }
    await keep();
  };

  const keep = async () => {
    // Read fresh: this runs after awaits, when the render's snapshot is old.
    const to = getHealth().pendingSwitch?.to;
    if (to && (await models.commitSwitch())) {
      toast.success(`Now using ${SmartDateModels[to].name}`);
    }
  };

  // The selected model is not on disk (deleted, or never downloaded): get
  // it here instead of waiting for the first scan. Asks first (D2).
  const downloadCurrent = async () => {
    const size = await models.getDownloadSize(current);
    const agreed = await confirm({
      title: `Download ${SmartDateModels[current].name}?`,
      message:
        `This downloads ${size === null ? SmartDateModels[current].sizeLabel : formatBytes(size)}` +
        (network.type === "cellular" ? " over mobile data" : "") +
        ". It runs entirely on your phone.",
      confirmLabel: "Download",
    });
    if (!agreed) return;
    const space = await models.checkSpace(current);
    if (!space.ok) {
      toast.error(
        "Not enough space",
        `It needs ${formatBytes(space.neededBytes)} free.`,
      );
      return;
    }
    const outcome = await models.download(current);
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

  const lastTest = test?.modelId === current ? test : null;
  const savedTest = health.testRuns[current];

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
            <FieldLabel>Model</FieldLabel>
            <View style={styles.chips}>
              {ModelIds.map((id) => (
                <Chip
                  key={id}
                  label={SmartDateModels[id].name}
                  selected={current === id}
                  disabled={!support.allowedModels.includes(id)}
                  onPress={() => void choose(id)}
                />
              ))}
            </View>
            {ModelIds.map((id) => (
              <ThemedText key={id} type="small" themeColor="textSecondary">
                {`${SmartDateModels[id].name}: ` +
                  (support.allowedModels.includes(id)
                    ? statusText(models.statuses[id])
                    : "needs more memory than this phone has")}
              </ThemedText>
            ))}
            {currentStatus.kind === "not-downloaded" && !pending && (
              <Button
                variant="primary"
                label={`Download ${SmartDateModels[current].name}`}
                disabled={!!step || !!downloadingId}
                onPress={() => void downloadCurrent()}
                style={styles.startAligned}
              />
            )}
            {downloadingId && (
              <Button
                label="Cancel download"
                onPress={() => void models.cancelDownload(downloadingId)}
                style={styles.startAligned}
              />
            )}
          </View>

          {pending && models.statuses[pending.to].kind === "ready" && !step && (
            <View style={styles.field}>
              <ThemedText type="small">
                {decisionText(pending.to, pending.from, test)}
              </ThemedText>
              <View style={styles.chips}>
                <Button
                  variant="primary"
                  label={`Keep ${SmartDateModels[pending.to].name}`}
                  onPress={() => void keep()}
                />
                <Button
                  label={`Stay on ${SmartDateModels[pending.from].name}`}
                  onPress={() => void models.rollbackSwitch()}
                />
              </View>
            </View>
          )}

          <View style={styles.field}>
            <Button
              label={step === "testing" ? "Testing…" : "Test on this phone"}
              loading={step === "testing"}
              disabled={currentStatus.kind !== "ready" || !!step}
              onPress={() => void testModel(current)}
              style={styles.startAligned}
            />
            <ThemedText type="small" themeColor="textSecondary">
              {lastTest
                ? testText(lastTest.ms, lastTest.ok, lastTest.slow)
                : savedTest
                  ? `Last test: ${testText(savedTest.ms, savedTest.ok, false)}`
                  : currentStatus.kind === "ready"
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
                {current === "enhanced"
                  ? "Reading has been slow on this phone. The Standard model may suit it better."
                  : "Reading has been slow on this phone. You may prefer to turn this off."}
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
            disabled={!!step}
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

function decisionText(
  to: SmartDateModelId,
  from: SmartDateModelId,
  test: (ModelTestResult & { modelId: SmartDateModelId }) | null,
): string {
  const toName = SmartDateModels[to].name;
  const fromName = SmartDateModels[from].name;
  if (test?.modelId === to) {
    return `${toName} took ${seconds(test.ms)} to read the sample. That's slow on this phone, so we recommend staying on ${fromName}.`;
  }
  return `${toName} is downloaded. Keep it, or stay on ${fromName}?`;
}

function seconds(ms: number | null): string {
  return ms === null ? "?" : `${(ms / 1000).toFixed(1)} s`;
}

const styles = StyleSheet.create({
  field: {
    gap: Spacing.two,
  },
  chips: {
    flexDirection: "row",
    flexWrap: "wrap",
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
