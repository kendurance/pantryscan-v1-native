import { File } from "expo-file-system";
import { Image } from "expo-image";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, View } from "react-native";

import { Button } from "@/components/button";
import { ThemedText } from "@/components/themed-text";
import { Spacing } from "@/constants/theme";
import { usePreferences } from "@/hooks/use-preferences";
import { isModelDownloaded } from "@/lib/expiry-reader/model-files";
import {
  isReadingExpiryDate,
  readExpiryDate,
} from "@/lib/expiry-reader/read-expiry-date";
import {
  FrameAspect,
  FrameCrop,
  PreviewAspect,
} from "@/lib/expiry-reader/scan-frame";
import type { ScanOutcome } from "@/lib/expiry-reader/scan-requests";
import type { ReadResult } from "@/lib/expiry-reader/types";

import { DateCamera } from "./date-camera";
import { ScanDateConsent } from "./scan-date-consent";
import { ScanResult } from "./scan-result";

type Stage =
  | { kind: "checking" }
  | { kind: "consent" }
  | { kind: "camera" }
  | { kind: "reading"; photoUri: string }
  | { kind: "result"; result: ReadResult };

type ScanExpiryFlowProps = {
  /**
   * Closes the screen; with an outcome for the date field, or none when the
   * user backed out.
   */
  onClose: (outcome?: ScanOutcome) => void;
};

/**
 * The whole scan-date flow on one screen: the download prompt on first use
 * (D2), the camera, the read, and the confirm step.
 *
 * The model is loaded for each read and freed after it (`readExpiryDate`
 * makes a fresh session each time, because a session keeps every earlier
 * photo), so nothing stays in memory while the camera is open.
 *
 * Files: the full photo is deleted as soon as it is read; the cropped copy
 * the confirm step shows is deleted on Retake and when the screen closes.
 */
export function ScanExpiryFlow({ onClose }: ScanExpiryFlowProps) {
  const { preferences } = usePreferences();
  const modelId = preferences.smartDateModel;
  const [stage, setStage] = useState<Stage>({ kind: "checking" });
  const readRef = useRef<AbortController | null>(null);
  const shownImageRef = useRef<string | null>(null);

  useEffect(() => {
    let current = true;
    void isModelDownloaded(modelId).then((ready) => {
      if (current) setStage({ kind: ready ? "camera" : "consent" });
    });
    return () => {
      current = false;
    };
  }, [modelId]);

  // Closing the screen (back gesture included) stops a read and cleans up.
  useEffect(
    () => () => {
      readRef.current?.abort();
      if (shownImageRef.current) deleteQuietly(shownImageRef.current);
    },
    [],
  );

  const read = async (photoUri: string) => {
    setStage({ kind: "reading", photoUri });
    const controller = new AbortController();
    readRef.current = controller;
    let result: ReadResult;
    try {
      // A read stopped by Retake may still be winding down.
      await waitForReader(controller.signal);
      result = await readExpiryDate(photoUri, {
        modelId,
        crop: FrameCrop,
        signal: controller.signal,
      });
    } finally {
      deleteQuietly(photoUri);
    }
    if (controller.signal.aborted) {
      // Retake or close: the stage has moved on already.
      if ("imageUri" in result) deleteQuietly(result.imageUri);
      return;
    }
    readRef.current = null;
    if (result.kind === "error" && result.reason === "model-missing") {
      setStage({ kind: "consent" });
      return;
    }
    if ("imageUri" in result) shownImageRef.current = result.imageUri;
    setStage({ kind: "result", result });
  };

  const retake = () => {
    readRef.current?.abort();
    readRef.current = null;
    if (shownImageRef.current) deleteQuietly(shownImageRef.current);
    shownImageRef.current = null;
    setStage({ kind: "camera" });
  };

  return (
    <ScrollView contentContainerStyle={styles.content}>
      {stage.kind === "checking" && <ActivityIndicator />}
      {stage.kind === "consent" && (
        <ScanDateConsent
          modelId={modelId}
          onReady={() => setStage({ kind: "camera" })}
          onDecline={() => onClose()}
        />
      )}
      {stage.kind === "camera" && (
        <DateCamera onCapture={(uri) => void read(uri)} />
      )}
      {stage.kind === "reading" && (
        <View style={styles.reading}>
          <FramedPhoto uri={stage.photoUri} />
          <View style={styles.readingStatus}>
            <ActivityIndicator />
            <ThemedText>Reading…</ThemedText>
          </View>
          <Button variant="ghost" label="Retake" onPress={retake} />
        </View>
      )}
      {stage.kind === "result" && (
        <ScanResult
          result={stage.result}
          onFinish={(outcome) => onClose(outcome)}
          onRetake={retake}
        />
      )}
    </ScrollView>
  );
}

/**
 * The part of the full photo inside the frame, shown while the read runs
 * (the cropped file only exists once it is done): the photo is drawn at the
 * scale where the frame fills this box, and shifted to the frame.
 */
function FramedPhoto({ uri }: { uri: string }) {
  const [boxWidth, setBoxWidth] = useState(0);
  const photoWidth = boxWidth / FrameCrop.width;
  const photoHeight = photoWidth / PreviewAspect;
  return (
    <View
      style={styles.framed}
      onLayout={(event) => setBoxWidth(event.nativeEvent.layout.width)}
    >
      {boxWidth > 0 && (
        <Image
          source={{ uri }}
          accessibilityLabel="The photo being read"
          style={{
            position: "absolute",
            width: photoWidth,
            height: photoHeight,
            left: -FrameCrop.x * photoWidth,
            top: -FrameCrop.y * photoHeight,
          }}
        />
      )}
    </View>
  );
}

/** How often to check whether a stopped read has finished. */
const ReaderPollMs = 200;

/** Resolves once no read is running, or at once if `signal` aborts. */
function waitForReader(signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const check = () => {
      if (signal.aborted || !isReadingExpiryDate()) resolve();
      else setTimeout(check, ReaderPollMs);
    };
    check();
  });
}

function deleteQuietly(uri: string) {
  try {
    new File(uri).delete();
  } catch {
    // Already gone, or the cache was cleared: nothing to do.
  }
}

const styles = StyleSheet.create({
  content: {
    padding: Spacing.four,
    gap: Spacing.four,
  },
  reading: {
    gap: Spacing.three,
  },
  readingStatus: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.two,
  },
  framed: {
    width: "100%",
    aspectRatio: FrameAspect,
    borderRadius: Spacing.two,
    overflow: "hidden",
    backgroundColor: "#000000",
  },
});
