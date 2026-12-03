import { fireEvent, render, screen } from "@testing-library/react-native";
import { File } from "expo-file-system";

import { ScanExpiryFlow } from "@/components/scan-expiry/scan-expiry-flow";
import {
  downloadModelFiles,
  getDownloadSize,
  isModelDownloaded,
} from "@/lib/expiry-reader/model-files";
import { resetModelStoreForTests } from "@/lib/expiry-reader/model-store";
import {
  isReadingExpiryDate,
  readExpiryDate,
} from "@/lib/expiry-reader/read-expiry-date";
import { FrameCrop } from "@/lib/expiry-reader/scan-frame";
import type { ReadResult } from "@/lib/expiry-reader/types";

jest.mock("@/lib/expiry-reader/read-expiry-date", () => ({
  readExpiryDate: jest.fn(),
  isReadingExpiryDate: jest.fn(() => false),
}));

jest.mock("@/lib/expiry-reader/model-files", () => ({
  isModelDownloaded: jest.fn(),
  modelBytesOnDisk: jest.fn(async () => 0),
  deleteModelFiles: jest.fn(),
  deleteAllModelFiles: jest.fn(),
  totalModelBytes: jest.fn(async () => 0),
  freeBytes: jest.fn(async () => 50 * 1024 ** 3),
  getDownloadSize: jest.fn(),
  downloadModelFiles: jest.fn(),
}));

// The camera has no native module under Jest; the stand-in "takes" a photo.
jest.mock("@/components/scan-expiry/date-camera", () => {
  const { Button } = jest.requireActual("@/components/button");
  return {
    DateCamera: ({ onCapture }: { onCapture: (uri: string) => void }) => (
      <Button
        label="Take photo"
        onPress={() => onCapture("file:///photo.jpg")}
      />
    ),
  };
});

jest.mock("@react-native-community/netinfo", () => ({
  useNetInfo: jest.fn(() => ({ type: "wifi" })),
}));

jest.mock("expo-file-system", () => ({ File: jest.fn() }));

const deleteFile = jest.fn();
const onClose = jest.fn();
const cropped = "file:///cache/cropped.jpg";

function readsAs(result: ReadResult) {
  jest.mocked(readExpiryDate).mockResolvedValue(result);
}

async function takePhoto() {
  await fireEvent.press(await screen.findByText("Take photo"));
}

beforeEach(() => {
  jest.clearAllMocks();
  resetModelStoreForTests();
  jest.mocked(isModelDownloaded).mockResolvedValue(true);
  jest.mocked(isReadingExpiryDate).mockReturnValue(false);
  jest
    .mocked(File)
    .mockImplementation(
      (uri) => ({ delete: () => deleteFile(uri) }) as unknown as File,
    );
});

describe("ScanExpiryFlow", () => {
  it("reads the framed part of the photo, then deletes the photo", async () => {
    readsAs({ kind: "none", raw: "NONE", imageUri: cropped });
    await render(<ScanExpiryFlow onClose={onClose} />);

    await takePhoto();
    await screen.findByText("Couldn't find a date in this photo");

    expect(readExpiryDate).toHaveBeenCalledWith(
      "file:///photo.jpg",
      expect.objectContaining({ modelId: "standard", crop: FrameCrop }),
    );
    expect(deleteFile).toHaveBeenCalledWith("file:///photo.jpg");
    // The cropped copy stays while it is shown.
    expect(deleteFile).not.toHaveBeenCalledWith(cropped);
  });

  describe("found", () => {
    beforeEach(() => {
      readsAs({
        kind: "found",
        date: "2027-05-28",
        raw: "",
        imageUri: cropped,
      });
    });

    it("shows the date and uses it on confirm", async () => {
      await render(<ScanExpiryFlow onClose={onClose} />);
      await takePhoto();

      expect(await screen.findByText("May 28, 2027")).toBeTruthy();
      expect(screen.queryByText("This date has already passed.")).toBeNull();
      await fireEvent.press(screen.getByText("Use this date"));

      expect(onClose).toHaveBeenCalledWith({
        kind: "date",
        date: "2027-05-28",
      });
    });

    it("hands the read date to the picker for Adjust", async () => {
      await render(<ScanExpiryFlow onClose={onClose} />);
      await takePhoto();

      await fireEvent.press(await screen.findByText("Adjust"));

      expect(onClose).toHaveBeenCalledWith({
        kind: "adjust",
        date: "2027-05-28",
      });
    });

    it("notes a date that has already passed (D11)", async () => {
      readsAs({
        kind: "found",
        date: "2020-01-31",
        raw: "",
        imageUri: cropped,
      });
      await render(<ScanExpiryFlow onClose={onClose} />);
      await takePhoto();

      expect(
        await screen.findByText("This date has already passed."),
      ).toBeTruthy();
      expect(screen.getByText("Use this date")).toBeTruthy();
    });
  });

  it("asks which reading of an ambiguous date is meant (D10)", async () => {
    readsAs({
      kind: "ambiguous",
      options: ["2027-05-12", "2027-12-05"],
      raw: "05/12/27",
      imageUri: cropped,
    });
    await render(<ScanExpiryFlow onClose={onClose} />);
    await takePhoto();

    await screen.findByText(
      "The date on the label can be read two ways. Which is it?",
    );
    await fireEvent.press(screen.getByText("Dec 5, 2027"));

    expect(onClose).toHaveBeenCalledWith({ kind: "date", date: "2027-12-05" });
  });

  it("offers Pick manually when no date is found", async () => {
    readsAs({ kind: "none", raw: "NONE", imageUri: cropped });
    await render(<ScanExpiryFlow onClose={onClose} />);
    await takePhoto();

    await fireEvent.press(await screen.findByText("Pick manually"));

    expect(onClose).toHaveBeenCalledWith({ kind: "pick" });
  });

  it("goes back to the camera on Retake, deleting the shown photo", async () => {
    readsAs({ kind: "none", raw: "NONE", imageUri: cropped });
    await render(<ScanExpiryFlow onClose={onClose} />);
    await takePhoto();

    await fireEvent.press(await screen.findByText("Retake"));

    expect(await screen.findByText("Take photo")).toBeTruthy();
    expect(deleteFile).toHaveBeenCalledWith(cropped);
    expect(onClose).not.toHaveBeenCalled();
  });

  describe("timeout", () => {
    beforeEach(() => {
      readsAs({ kind: "error", reason: "timeout" });
    });

    it("says so and offers Pick manually", async () => {
      await render(<ScanExpiryFlow onClose={onClose} />);
      await takePhoto();

      expect(
        await screen.findByText("This is taking too long on this phone"),
      ).toBeTruthy();
      await fireEvent.press(screen.getByText("Pick manually"));
      expect(onClose).toHaveBeenCalledWith({ kind: "pick" });
    });

    it("holds Retake while the stopped read winds down", async () => {
      await render(<ScanExpiryFlow onClose={onClose} />);
      // Free when the photo is taken; still winding down after the timeout.
      jest
        .mocked(isReadingExpiryDate)
        .mockReturnValueOnce(false)
        .mockReturnValue(true);
      await takePhoto();

      expect(await screen.findByText("Finishing up…")).toBeTruthy();
      expect(screen.queryByText("Retake")).toBeNull();
    });
  });

  it("shows a plain message for other errors", async () => {
    readsAs({ kind: "error", reason: "failed", message: "boom" });
    await render(<ScanExpiryFlow onClose={onClose} />);
    await takePhoto();

    expect(await screen.findByText("Couldn't read the date")).toBeTruthy();
    expect(screen.getByText("Pick manually")).toBeTruthy();
    expect(screen.getByText("Retake")).toBeTruthy();
  });

  describe("first use (D2)", () => {
    beforeEach(() => {
      jest.mocked(isModelDownloaded).mockResolvedValue(false);
      jest.mocked(getDownloadSize).mockResolvedValue(600 * 1024 ** 2);
    });

    it("asks before downloading, with the exact size", async () => {
      await render(<ScanExpiryFlow onClose={onClose} />);

      expect(
        await screen.findByText(
          "Smart date reading needs a one-time 600 MB download. It runs entirely on your phone.",
        ),
      ).toBeTruthy();
      expect(downloadModelFiles).not.toHaveBeenCalled();
      expect(screen.queryByText("Take photo")).toBeNull();
    });

    it("closes without downloading on Not now", async () => {
      await render(<ScanExpiryFlow onClose={onClose} />);

      await fireEvent.press(await screen.findByText("Not now"));

      expect(onClose).toHaveBeenCalledWith();
      expect(downloadModelFiles).not.toHaveBeenCalled();
    });

    it("downloads on Download, then opens the camera", async () => {
      jest.mocked(downloadModelFiles).mockImplementation(async () => {
        jest.mocked(isModelDownloaded).mockResolvedValue(true);
      });
      await render(<ScanExpiryFlow onClose={onClose} />);

      await fireEvent.press(await screen.findByText("Download"));

      expect(await screen.findByText("Take photo")).toBeTruthy();
      expect(downloadModelFiles).toHaveBeenCalledWith(
        "standard",
        expect.anything(),
      );
    });

    it("warns on mobile data", async () => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { useNetInfo } = require("@react-native-community/netinfo");
      jest.mocked(useNetInfo).mockReturnValue({ type: "cellular" });
      await render(<ScanExpiryFlow onClose={onClose} />);

      expect(await screen.findByText("You're on mobile data.")).toBeTruthy();
    });

    it("comes back to the prompt if the model went missing", async () => {
      jest.mocked(isModelDownloaded).mockResolvedValue(true);
      readsAs({ kind: "error", reason: "model-missing" });
      await render(<ScanExpiryFlow onClose={onClose} />);
      await takePhoto();

      expect(await screen.findByText("Not now")).toBeTruthy();
    });
  });
});
