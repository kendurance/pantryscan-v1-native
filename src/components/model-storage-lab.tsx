import { useState } from "react";

import { LabButton } from "./lab-button";
import { LabRow, LabSection } from "./lab-screen";
import { ThemedText } from "./themed-text";

import { usePreferences } from "@/hooks/use-preferences";
import { useSmartDateModels } from "@/hooks/use-smart-date-models";
import { getHealth, updateHealth } from "@/lib/expiry-reader/health";
import type {
  ModelStatus,
  SwitchOutcome,
} from "@/lib/expiry-reader/model-store";
import { SmartDateModels } from "@/lib/expiry-reader/models";
import type { SmartDateModelId } from "@/lib/expiry-reader/types";
import { confirm } from "@/lib/confirm";
import { toast } from "@/lib/toast";

const ModelIds = Object.keys(SmartDateModels) as SmartDateModelId[];

/*
 * Phase 2 test panel for model management, ahead of the Settings section
 * (Phase 5): drives every action of `useSmartDateModels` and shows its state,
 * so download, switch, and delete all can be checked on a phone. Downloads
 * start only from a button press here, which is the consent.
 */
export function ModelStorageLab() {
  const models = useSmartDateModels();
  const { preferences, setPreference } = usePreferences();
  const [sizes, setSizes] = useState<string | null>(null);
  const [working, setWorking] = useState(false);

  const current = preferences.smartDateModel;
  const other: SmartDateModelId =
    current === "standard" ? "enhanced" : "standard";
  const health = getHealth();

  const run = async (task: () => Promise<unknown>) => {
    setWorking(true);
    try {
      await task();
    } catch (error) {
      toast.error(
        "Failed",
        error instanceof Error ? error.message : String(error),
      );
    } finally {
      setWorking(false);
    }
  };

  const checkSizes = () =>
    run(async () => {
      const lines = await Promise.all(
        ModelIds.map(async (id) => {
          const [size, space] = await Promise.all([
            models.getDownloadSize(id),
            models.checkSpace(id),
          ]);
          return (
            `${SmartDateModels[id].name}: download ${size === null ? "unknown" : bytes(size)}, ` +
            `needs ${bytes(space.neededBytes)}, ${space.ok ? "fits" : "does not fit"}`
          );
        }),
      );
      const free = (await models.checkSpace("standard")).freeBytes;
      setSizes(
        [...lines, `Free: ${free === null ? "unknown" : bytes(free)}`].join(
          "\n",
        ),
      );
    });

  const download = (id: SmartDateModelId) =>
    run(async () => {
      const outcome = await models.download(id);
      if (outcome.kind === "failed") {
        toast.error("Download failed", outcome.message);
      }
    });

  const switchTo = (to: SmartDateModelId) =>
    run(async () => {
      const outcome = await models.beginSwitch(to);
      toast.success("Switch", switchLabel(outcome));
    });

  const deleteAll = () =>
    run(async () => {
      const ok = await confirm({
        title: "Delete all models?",
        message: `${bytes(models.totalBytesOnDisk)} will be freed.`,
        confirmLabel: "Delete",
        destructive: true,
      });
      if (ok) await models.deleteAll();
    });

  return (
    <LabSection title="Model storage (Phase 2)">
      <ThemedText type="small" themeColor="textSecondary">
        {`In use: ${SmartDateModels[current].name}. ` +
          `On disk in total: ${bytes(models.totalBytesOnDisk)}.` +
          (models.pendingSwitch
            ? ` Switch pending: ${models.pendingSwitch.from} to ${models.pendingSwitch.to}.`
            : "")}
      </ThemedText>
      {ModelIds.map((id) => {
        const status = models.statuses[id];
        return (
          <LabRow key={id}>
            <ThemedText type="small">
              {`${SmartDateModels[id].name}: ${statusLabel(status)}`}
            </ThemedText>
            {status.kind === "downloading" ? (
              <LabButton
                label="Cancel"
                onPress={() => void models.cancelDownload(id)}
              />
            ) : (
              <>
                <LabButton
                  label="Download"
                  disabled={working || status.kind === "ready"}
                  onPress={() => void download(id)}
                />
                <LabButton
                  label="Delete"
                  disabled={working}
                  onPress={() => void run(() => models.deleteModel(id))}
                />
              </>
            )}
          </LabRow>
        );
      })}
      <LabRow>
        <LabButton
          label={`Switch to ${SmartDateModels[other].name}`}
          disabled={working}
          onPress={() => void switchTo(other)}
        />
        <LabButton
          label="Commit"
          emphasis="strong"
          disabled={working || !models.pendingSwitch}
          onPress={() =>
            void run(async () => {
              if (!(await models.commitSwitch())) {
                toast.error("Commit refused", "The new model is not ready.");
              }
            })
          }
        />
        <LabButton
          label="Roll back"
          disabled={working || !models.pendingSwitch}
          onPress={() => void run(() => models.rollbackSwitch())}
        />
      </LabRow>
      <LabRow>
        <LabButton
          label="Check sizes"
          disabled={working}
          onPress={() => void checkSizes()}
        />
        <LabButton
          label="Delete all models"
          disabled={working}
          onPress={() => void deleteAll()}
        />
      </LabRow>
      {sizes ? (
        <ThemedText type="small" themeColor="textSecondary">
          {sizes}
        </ThemedText>
      ) : null}
      <ThemedText type="small" themeColor="textSecondary">
        {`Last app read: load ${ms(health.lastLoadMs)}, read ${ms(health.lastReadMs)}.`}
      </ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        {`Smart date reading: ${preferences.smartDateReading ? "on" : "off"}. ` +
          `Unfinished reads in a row: ${health.consecutiveUnfinished}. ` +
          `Slow reads in a row: ${health.consecutiveSlow}.`}
      </ThemedText>
      <LabRow>
        <LabButton
          label="Turn it back on"
          disabled={working}
          onPress={() => {
            // Undoes a Phase 4 step-down until Settings has the toggle.
            updateHealth({ consecutiveUnfinished: 0, consecutiveSlow: 0 });
            setPreference("smartDateReading", true);
          }}
        />
      </LabRow>
    </LabSection>
  );
}

function statusLabel(status: ModelStatus): string {
  switch (status.kind) {
    case "checking":
      return "checking";
    case "not-downloaded":
      return "not downloaded";
    case "downloading":
      return `downloading ${Math.round(status.progress * 100)}%`;
    case "ready":
      return `ready (${bytes(status.bytes)})`;
  }
}

function switchLabel(outcome: SwitchOutcome): string {
  switch (outcome.kind) {
    case "downloaded":
      return "Downloaded. Commit or roll back.";
    case "same-model":
      return "Already using that model.";
    case "no-space":
      return `Not enough space: needs ${bytes(outcome.neededBytes)}.`;
    case "cancelled":
      return "Cancelled; rolled back.";
    case "failed":
      return `Failed; rolled back. ${outcome.message}`;
  }
}

function bytes(value: number): string {
  if (value >= 1024 ** 3) return `${(value / 1024 ** 3).toFixed(2)} GB`;
  return `${Math.round(value / 1024 ** 2)} MB`;
}

function ms(value: number | null): string {
  return value === null ? "none yet" : `${(value / 1000).toFixed(1)} s`;
}
