import { Image } from "expo-image";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";

import { Button } from "@/components/button";
import { ThemedText } from "@/components/themed-text";
import { Spacing } from "@/constants/theme";
import { isReadingExpiryDate } from "@/lib/expiry-reader/read-expiry-date";
import { FrameAspect } from "@/lib/expiry-reader/scan-frame";
import type { ScanOutcome } from "@/lib/expiry-reader/scan-requests";
import type { ReadResult } from "@/lib/expiry-reader/types";
import { daysUntil } from "@/lib/iso-date";

import { formatDate } from "./format";

/** How often to check whether an abandoned read has finished winding down. */
const BusyPollMs = 500;

type ScanResultProps = {
  result: ReadResult;
  onFinish: (outcome: ScanOutcome) => void;
  onRetake: () => void;
};

/**
 * What the read found, always confirmed by the user: nothing is saved
 * without a tap here.
 */
export function ScanResult({ result, onFinish, onRetake }: ScanResultProps) {
  const pick = () => onFinish({ kind: "pick" });

  return (
    <View style={styles.container}>
      {"imageUri" in result && (
        <Image
          source={{ uri: result.imageUri }}
          style={styles.photo}
          contentFit="contain"
          accessibilityLabel="The photo that was read"
        />
      )}
      {/* Development builds only: what the model copied, to see why a
          label fails (misread, or nothing seen). */}
      {__DEV__ && "raw" in result && (
        <ThemedText type="code" themeColor="textSecondary">
          {`Model read: ${result.raw || "(nothing)"}`}
        </ThemedText>
      )}
      {__DEV__ && result.kind === "error" && result.message && (
        <ThemedText type="code" themeColor="textSecondary">
          {`Error: ${result.message}`}
        </ThemedText>
      )}
      <ResultBody result={result} onFinish={onFinish} />
      <View style={styles.actions}>
        {result.kind === "found" ? (
          <Button
            label="Adjust"
            onPress={() => onFinish({ kind: "adjust", date: result.date })}
          />
        ) : (
          <Button
            variant={result.kind === "ambiguous" ? "secondary" : "primary"}
            label="Pick manually"
            onPress={pick}
          />
        )}
        <RetakeButton
          waitForReader={result.kind === "error"}
          onRetake={onRetake}
        />
      </View>
    </View>
  );
}

function ResultBody({
  result,
  onFinish,
}: Pick<ScanResultProps, "result" | "onFinish">) {
  switch (result.kind) {
    case "found": {
      const past = daysUntil(result.date) < 0;
      return (
        <View style={styles.body}>
          <ThemedText themeColor="textSecondary">Expiry date</ThemedText>
          <ThemedText type="title">{formatDate(result.date)}</ThemedText>
          {past && (
            <ThemedText themeColor="warning">
              This date has already passed.
            </ThemedText>
          )}
          <Button
            variant="primary"
            label="Use this date"
            onPress={() => onFinish({ kind: "date", date: result.date })}
          />
        </View>
      );
    }
    case "ambiguous":
      return (
        <View style={styles.body}>
          <ThemedText>
            The date on the label can be read two ways. Which is it?
          </ThemedText>
          {result.options.map((date, index) => (
            <Button
              key={date}
              variant={index === 0 ? "primary" : "secondary"}
              label={formatDate(date)}
              onPress={() => onFinish({ kind: "date", date })}
            />
          ))}
        </View>
      );
    case "none":
      return (
        <View style={styles.body}>
          <ThemedText type="subtitle">
            {"Couldn't find a date in this photo"}
          </ThemedText>
          <ThemedText themeColor="textSecondary">
            Try again with the date filling the box, or pick it yourself.
          </ThemedText>
        </View>
      );
    case "error":
      return (
        <View style={styles.body}>
          <ThemedText type="subtitle">
            {result.reason === "timeout"
              ? "This is taking too long on this phone"
              : "Couldn't read the date"}
          </ThemedText>
          <ThemedText themeColor="textSecondary">
            {result.reason === "timeout"
              ? "Pick the date yourself, or try another photo."
              : "Something went wrong reading the photo. Pick the date yourself, or try again."}
          </ThemedText>
        </View>
      );
  }
}

/**
 * A timed-out read may still be running (generation cannot always be
 * interrupted), and only one read runs at a time, so Retake waits for it.
 */
function RetakeButton({
  waitForReader,
  onRetake,
}: {
  waitForReader: boolean;
  onRetake: () => void;
}) {
  const [busy, setBusy] = useState(
    () => waitForReader && isReadingExpiryDate(),
  );

  useEffect(() => {
    if (!busy) return;
    const timer = setInterval(() => {
      if (!isReadingExpiryDate()) setBusy(false);
    }, BusyPollMs);
    return () => clearInterval(timer);
  }, [busy]);

  return (
    <Button
      variant="ghost"
      label={busy ? "Finishing up…" : "Retake"}
      disabled={busy}
      onPress={onRetake}
    />
  );
}

const styles = StyleSheet.create({
  container: {
    gap: Spacing.four,
  },
  photo: {
    width: "100%",
    aspectRatio: FrameAspect,
    borderRadius: Spacing.two,
    backgroundColor: "#000000",
  },
  body: {
    gap: Spacing.two,
  },
  actions: {
    gap: Spacing.two,
  },
});
