import { CameraView, useCameraPermissions } from "expo-camera";
import * as Haptics from "expo-haptics";
import { useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { GestureDetector, usePinchGesture } from "react-native-gesture-handler";

import { Button } from "@/components/button";
import { PermissionGate } from "@/components/permission-gate";
import { ThemedText } from "@/components/themed-text";
import { Icons } from "@/constants/icons";
import { Spacing } from "@/constants/theme";
import {
  FrameAspect,
  FrameWidth,
  PreviewAspect,
} from "@/lib/expiry-reader/scan-frame";
import { toast } from "@/lib/toast";

/**
 * How far a pinch moves the camera's zoom (0 to 1, the lens's whole range):
 * spreading the fingers to twice their distance adds this much. Tune on the
 * Pixel.
 */
const PinchZoomPerScale = 0.3;
/** How far one tap of a zoom button moves the zoom. Tune on the Pixel. */
const ZoomStep = 0.05;

type DateCameraProps = {
  /** Called with the full photo; the caller crops it to the frame. */
  onCapture: (photoUri: string) => void;
};

/**
 * The scan-date camera: a 3:4 preview with the frame, a flashlight toggle,
 * pinch to zoom, and the shutter. Zoom lets the user fill the box with the
 * date from a distance the lens can still focus at; moving closer blurs it.
 */
export function DateCamera({ onCapture }: DateCameraProps) {
  const [permission, requestPermission] = useCameraPermissions();

  return (
    <PermissionGate
      permission={permission}
      request={requestPermission}
      rationale="PantryScan uses the camera to read the expiry date on the label. The photo stays on your phone."
    >
      <CameraSurface onCapture={onCapture} />
    </PermissionGate>
  );
}

function CameraSurface({ onCapture }: DateCameraProps) {
  const cameraRef = useRef<CameraView>(null);
  // The continuous light, not the flash: glare from a flash hides printed dates.
  const [light, setLight] = useState(false);
  const [zoom, setZoom] = useState(0);
  const [capturing, setCapturing] = useState(false);
  const pinchStartRef = useRef(0);

  const pinch = usePinchGesture({
    runOnJS: true,
    onActivate: () => {
      pinchStartRef.current = zoom;
    },
    onUpdate: (event) => {
      const next =
        pinchStartRef.current + (event.scale - 1) * PinchZoomPerScale;
      setZoom(Math.min(1, Math.max(0, next)));
    },
  });

  const stepZoom = (direction: 1 | -1) => {
    setZoom((current) => {
      const next = Math.round((current + direction * ZoomStep) * 100) / 100;
      return Math.min(1, Math.max(0, next));
    });
  };

  const capture = async () => {
    if (!cameraRef.current || capturing) return;
    setCapturing(true);
    try {
      const photo = await cameraRef.current.takePictureAsync({ quality: 0.9 });
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      onCapture(photo.uri);
    } catch (error) {
      toast.error(
        "Couldn't take the photo",
        error instanceof Error ? error.message : String(error),
      );
      setCapturing(false);
    }
  };

  return (
    <View style={styles.container}>
      <GestureDetector gesture={pinch}>
        <View style={styles.preview}>
          <CameraView
            ref={cameraRef}
            style={StyleSheet.absoluteFill}
            facing="back"
            enableTorch={light}
            zoom={zoom}
          />
          <View pointerEvents="none" style={styles.frame} />
        </View>
      </GestureDetector>

      <ThemedText themeColor="textSecondary" style={styles.hint}>
        Fit the date inside the box. Zoom in rather than moving closer.
      </ThemedText>

      {/* Zoom buttons sit right above the shutter, in thumb reach: the other
          hand is usually holding the item. Pinch works too. */}
      <View style={styles.controls}>
        <Button
          iconOnly
          icon={Icons.zoomOut}
          accessibilityLabel="Zoom out"
          disabled={zoom <= 0}
          onPress={() => stepZoom(-1)}
        />
        <Button
          variant="ghost"
          label={zoom > 0 ? `Zoom ${Math.round(zoom * 100)}%` : "No zoom"}
          accessibilityHint="Resets the zoom"
          disabled={zoom <= 0}
          onPress={() => setZoom(0)}
          style={styles.zoomLevel}
        />
        <Button
          iconOnly
          icon={Icons.zoomIn}
          accessibilityLabel="Zoom in"
          disabled={zoom >= 1}
          onPress={() => stepZoom(1)}
        />
      </View>

      <View style={styles.controls}>
        <Button
          iconOnly
          icon={Icons.flashlight}
          variant={light ? "primary" : "secondary"}
          accessibilityLabel={
            light ? "Turn off the light" : "Turn on the light"
          }
          onPress={() => setLight((on) => !on)}
        />
        <Button
          variant="primary"
          icon={Icons.camera}
          label="Take photo"
          loading={capturing}
          onPress={() => void capture()}
          style={styles.shutter}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: Spacing.three,
  },
  preview: {
    width: "100%",
    aspectRatio: PreviewAspect,
    borderRadius: Spacing.three,
    overflow: "hidden",
    backgroundColor: "#000000",
    alignItems: "center",
    justifyContent: "center",
  },
  frame: {
    width: `${FrameWidth * 100}%`,
    aspectRatio: FrameAspect,
    borderWidth: 2,
    borderColor: "#ffffff",
    borderRadius: Spacing.two,
  },
  hint: {
    textAlign: "center",
  },
  controls: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Spacing.three,
  },
  shutter: {
    flex: 1,
  },
  zoomLevel: {
    flex: 1,
  },
});
