import { useNetInfo } from "@react-native-community/netinfo";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";

import { Button } from "@/components/button";
import { ThemedText } from "@/components/themed-text";
import { Spacing } from "@/constants/theme";
import { useSmartDateModel } from "@/hooks/use-smart-date-model";
import { SmartDateModel } from "@/lib/expiry-reader/models";

import { formatBytes } from "./format";

type ScanDateConsentProps = {
  /** The model is on disk: go on to the camera. */
  onReady: () => void;
  /** "Not now": close without downloading. */
  onDecline: () => void;
};

/**
 * Asks before the one-time model download (D2). Nothing downloads without
 * the user tapping Download here. Shows the exact size from the server (the
 * rough size until it answers), and warns on mobile data.
 */
export function ScanDateConsent({ onReady, onDecline }: ScanDateConsentProps) {
  const models = useSmartDateModel();
  const network = useNetInfo();
  const [size, setSize] = useState<number | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const { status } = models;
  const downloading = status.kind === "downloading";

  const { getDownloadSize } = models;
  useEffect(() => {
    let current = true;
    void getDownloadSize().then((bytes) => {
      if (current) setSize(bytes);
    });
    return () => {
      current = false;
    };
  }, [getDownloadSize]);

  const download = async () => {
    setProblem(null);
    const space = await models.checkSpace();
    if (!space.ok) {
      setProblem(
        `Not enough free space. It needs ${formatBytes(space.neededBytes)}` +
          (space.freeBytes === null
            ? "."
            : `; ${formatBytes(space.freeBytes)} is free.`),
      );
      return;
    }
    const outcome = await models.download();
    if (outcome.kind === "done") onReady();
    else if (outcome.kind === "failed") {
      setProblem("The download stopped. Check your connection and try again.");
    }
  };

  const sizeText = size === null ? SmartDateModel.sizeLabel : formatBytes(size);

  return (
    <View style={styles.container}>
      <ThemedText type="subtitle">Read dates from photos</ThemedText>
      <ThemedText>
        {`Smart date reading needs a one-time ${sizeText} download. It runs entirely on your phone.`}
      </ThemedText>
      {network.type === "cellular" && (
        <ThemedText themeColor="warning">{"You're on mobile data."}</ThemedText>
      )}
      {downloading && (
        <ThemedText themeColor="textSecondary">
          {`Downloading ${Math.round(status.progress * 100)}%`}
        </ThemedText>
      )}
      {problem && <ThemedText themeColor="danger">{problem}</ThemedText>}

      <View style={styles.actions}>
        <Button
          variant="primary"
          label={downloading ? "Downloading" : "Download"}
          loading={downloading}
          onPress={() => void download()}
        />
        <Button
          variant="ghost"
          label="Not now"
          onPress={() => {
            // Stopping keeps the bytes so far; the next download resumes.
            if (downloading) void models.cancelDownload();
            onDecline();
          }}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: Spacing.three,
    padding: Spacing.four,
  },
  actions: {
    gap: Spacing.two,
  },
});
