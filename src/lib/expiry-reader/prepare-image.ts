import { File } from "expo-file-system";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { decode as decodeJpeg } from "jpeg-js";
import type { ImageBuffer } from "react-native-executorch/cv";

/**
 * The longest side, in pixels, of the image handed to the model.
 *
 * The LFM 2.5 VL preprocessor letterboxes every image into 512x512, so any
 * detail beyond 512 pixels is thrown away inside the library anyway. Shrinking
 * here first keeps the JPEG decode below (plain JavaScript) fast and the pixel
 * buffer small.
 */
export const ModelImageMaxSide = 512;

/** A crop rectangle as fractions (0 to 1) of the photo's width and height. */
export type CropFraction = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type PreparedImage = {
  /** RGB pixels, ready for `sendMessage`. */
  image: ImageBuffer;
  /** The cropped, shrunk JPEG the pixels came from, for showing on screen. */
  previewUri: string;
  /** Time spent cropping, shrinking, and decoding, in milliseconds. */
  durationMs: number;
};

/**
 * Turns a photo on disk into the pixel buffer the model reads.
 *
 * react-native-executorch takes raw RGB pixels and has no file decoder, and
 * expo-image-manipulator only writes encoded files. So: crop and shrink
 * natively, save a small JPEG, then decode that JPEG with jpeg-js.
 */
export async function prepareImage(
  uri: string,
  options: { crop?: CropFraction; maxSide?: number } = {},
): Promise<PreparedImage> {
  const { crop, maxSide = ModelImageMaxSide } = options;
  const startedAt = performance.now();

  // Downsample while decoding, so a 12 MP camera photo never sits in memory at
  // full size. The crop still needs enough pixels left to read small print, so
  // the cap stays well above the final size.
  const context = ImageManipulator.manipulate(uri, {
    maxWidth: maxSide * 4,
    maxHeight: maxSide * 4,
  });
  // Rendered once only to learn the loaded size, which the crop is based on.
  const loaded = await context.renderAsync();
  let width = loaded.width;
  let height = loaded.height;

  if (crop) {
    const rect = {
      originX: Math.round(crop.x * loaded.width),
      originY: Math.round(crop.y * loaded.height),
      width: Math.round(crop.width * loaded.width),
      height: Math.round(crop.height * loaded.height),
    };
    context.crop(rect);
    width = rect.width;
    height = rect.height;
  }

  if (Math.max(width, height) > maxSide) {
    context.resize(
      width >= height
        ? { width: maxSide, height: null }
        : { width: null, height: maxSide },
    );
  }
  const final = await context.renderAsync();
  const saved = await final.saveAsync({
    format: SaveFormat.JPEG,
    compress: 0.95,
  });

  // Free the native bitmaps now rather than whenever garbage collection runs:
  // the model is about to need that memory.
  loaded.release();
  final.release();
  context.release();

  const bytes = await new File(saved.uri).bytes();
  const decoded = decodeJpeg(bytes, { useTArray: true, formatAsRGBA: false });

  return {
    image: {
      data: decoded.data,
      width: decoded.width,
      height: decoded.height,
      format: "rgb",
      layout: "hwc",
    },
    previewUri: saved.uri,
    durationMs: performance.now() - startedAt,
  };
}
