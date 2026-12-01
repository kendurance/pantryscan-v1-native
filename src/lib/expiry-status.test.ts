import { expiryStatus } from "./expiry-status";
import { toIsoDate } from "./iso-date";

function isoDaysFromNow(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return toIsoDate(date);
}

describe("expiryStatus", () => {
  it("reports a missing date", () => {
    expect(expiryStatus(undefined, 3)).toEqual({
      tone: "none",
      text: "No expiry set",
    });
  });

  it("says yesterday for an item that expired one day ago", () => {
    expect(expiryStatus(isoDaysFromNow(-1), 3)).toEqual({
      tone: "expired",
      text: "Expired yesterday",
    });
  });

  it("counts the days since an older expiry", () => {
    expect(expiryStatus(isoDaysFromNow(-4), 3)).toEqual({
      tone: "expired",
      text: "Expired 4 days ago",
    });
  });

  it("flags today and tomorrow as soon", () => {
    expect(expiryStatus(isoDaysFromNow(0), 3)).toEqual({
      tone: "soon",
      text: "Expires today",
    });
    expect(expiryStatus(isoDaysFromNow(1), 3)).toEqual({
      tone: "soon",
      text: "Expires tomorrow",
    });
  });

  it("treats the last day of the lead time as soon", () => {
    expect(expiryStatus(isoDaysFromNow(3), 3).tone).toBe("soon");
  });

  it("treats anything past the lead time as later", () => {
    expect(expiryStatus(isoDaysFromNow(4), 3)).toEqual({
      tone: "later",
      text: "Expires in 4 days",
    });
  });

  it("follows a different lead time", () => {
    expect(expiryStatus(isoDaysFromNow(5), 7).tone).toBe("soon");
  });
});
