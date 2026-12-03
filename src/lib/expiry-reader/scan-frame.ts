import type { CropFraction } from "./prepare-image";

/**
 * The scan-date camera's frame: a short, wide box in the middle of a 3:4
 * preview. Shorter and narrower than the Phase 0 lab's (0.85 wide, 2.5:1),
 * because extra label text inside the box pulled the model off the date on
 * the Pixel. Tune on the Pixel.
 */
export const FrameWidth = 0.75;
/** Width to height of the box. */
export const FrameAspect = 3;
/**
 * Width to height of the preview, the default still shape on Android
 * phones, so the box covers the same part of the photo as of the preview.
 */
export const PreviewAspect = 3 / 4;

/** The box as fractions of the photo, for `readExpiryDate`'s `crop`. */
export const FrameCrop: CropFraction = (() => {
  const height = (FrameWidth / FrameAspect) * PreviewAspect;
  return {
    x: (1 - FrameWidth) / 2,
    y: (1 - height) / 2,
    width: FrameWidth,
    height,
  };
})();
