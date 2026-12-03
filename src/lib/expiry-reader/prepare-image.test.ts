import { File } from "expo-file-system";
import { ImageManipulator } from "expo-image-manipulator";
import { decode } from "jpeg-js";

import { ModelImageMaxSide, prepareImage } from "./prepare-image";

jest.mock("expo-image-manipulator", () => ({
  ImageManipulator: { manipulate: jest.fn() },
  SaveFormat: { JPEG: "jpeg" },
}));
jest.mock("expo-file-system", () => ({ File: jest.fn() }));
jest.mock("jpeg-js", () => ({ decode: jest.fn() }));

/** A fake manipulation context: the photo loads at `width` x `height`. */
function fakeContext(width: number, height: number) {
  const loaded = { width, height, release: jest.fn() };
  const final = {
    release: jest.fn(),
    saveAsync: jest.fn(async () => ({ uri: "file:///cache/prepared.jpg" })),
  };
  const context = {
    renderAsync: jest
      .fn()
      .mockResolvedValueOnce(loaded)
      .mockResolvedValueOnce(final),
    crop: jest.fn(),
    resize: jest.fn(),
    release: jest.fn(),
  };
  jest
    .mocked(ImageManipulator.manipulate)
    .mockReturnValue(
      context as unknown as ReturnType<typeof ImageManipulator.manipulate>,
    );
  return { context, loaded, final };
}

beforeEach(() => {
  jest.clearAllMocks();
  jest
    .mocked(File)
    .mockImplementation(
      () =>
        ({ bytes: async () => new Uint8Array([1, 2, 3]) }) as unknown as File,
    );
  jest.mocked(decode).mockReturnValue({
    width: 512,
    height: 204,
    data: new Uint8Array(512 * 204 * 3),
  } as ReturnType<typeof decode>);
});

describe("prepareImage", () => {
  it("downsamples while loading, so a 12 MP photo never sits in memory", async () => {
    fakeContext(1536, 2048);
    await prepareImage("file:///photo.jpg");

    expect(ImageManipulator.manipulate).toHaveBeenCalledWith(
      "file:///photo.jpg",
      {
        maxWidth: ModelImageMaxSide * 4,
        maxHeight: ModelImageMaxSide * 4,
      },
    );
  });

  it("crops to the camera frame, measured on the loaded size", async () => {
    const { context } = fakeContext(1500, 2000);
    await prepareImage("file:///photo.jpg", {
      crop: { x: 0.1, y: 0.4, width: 0.8, height: 0.2 },
    });

    expect(context.crop).toHaveBeenCalledWith({
      originX: 150,
      originY: 800,
      width: 1200,
      height: 400,
    });
    // 1200 x 400 shrinks so its longest side is 512.
    expect(context.resize).toHaveBeenCalledWith({ width: 512, height: null });
  });

  it("shrinks a tall image by its height", async () => {
    const { context } = fakeContext(600, 1000);
    await prepareImage("file:///photo.jpg");

    expect(context.crop).not.toHaveBeenCalled();
    expect(context.resize).toHaveBeenCalledWith({ width: null, height: 512 });
  });

  it("leaves a small image at its size", async () => {
    const { context } = fakeContext(400, 300);
    await prepareImage("file:///photo.jpg");

    expect(context.resize).not.toHaveBeenCalled();
  });

  it("returns RGB pixels and the prepared file, and frees the bitmaps", async () => {
    const { context, loaded, final } = fakeContext(1536, 2048);
    const prepared = await prepareImage("file:///photo.jpg");

    expect(decode).toHaveBeenCalledWith(new Uint8Array([1, 2, 3]), {
      useTArray: true,
      formatAsRGBA: false,
    });
    expect(prepared.image).toMatchObject({
      width: 512,
      height: 204,
      format: "rgb",
      layout: "hwc",
    });
    expect(prepared.previewUri).toBe("file:///cache/prepared.jpg");
    expect(loaded.release).toHaveBeenCalled();
    expect(final.release).toHaveBeenCalled();
    expect(context.release).toHaveBeenCalled();
  });
});
