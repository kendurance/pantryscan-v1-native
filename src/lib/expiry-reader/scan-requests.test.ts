import { FrameCrop } from "./scan-frame";
import {
  newScanRequestId,
  setScanOutcome,
  takeScanOutcome,
} from "./scan-requests";

describe("scan requests", () => {
  it("hands an outcome to its request once", () => {
    const id = newScanRequestId();
    setScanOutcome(id, { kind: "date", date: "2027-05-28" });

    expect(takeScanOutcome(id)).toEqual({ kind: "date", date: "2027-05-28" });
    expect(takeScanOutcome(id)).toBeUndefined();
  });

  it("keeps requests apart", () => {
    const first = newScanRequestId();
    const second = newScanRequestId();
    expect(first).not.toBe(second);

    setScanOutcome(first, { kind: "pick" });

    expect(takeScanOutcome(second)).toBeUndefined();
    expect(takeScanOutcome(first)).toEqual({ kind: "pick" });
  });
});

describe("scan frame", () => {
  it("is a centred box inside the photo", () => {
    const { x, y, width, height } = FrameCrop;
    expect(x).toBeCloseTo((1 - width) / 2);
    expect(y).toBeCloseTo((1 - height) / 2);
    expect(x + width).toBeLessThanOrEqual(1);
    expect(y + height).toBeLessThanOrEqual(1);
  });

  it("covers the preview box's shape: 3:1 on a 3:4 photo", () => {
    // In pixels of a 3000 x 4000 photo, the box is three times as wide as tall.
    const pixelWidth = FrameCrop.width * 3000;
    const pixelHeight = FrameCrop.height * 4000;
    expect(pixelWidth / pixelHeight).toBeCloseTo(3);
  });
});
