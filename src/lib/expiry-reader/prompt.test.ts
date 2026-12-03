import { ExpiryPrompt, MaxReplyTokens } from "./prompt";

describe("ExpiryPrompt", () => {
  // A snapshot, so every prompt change shows up in review: small wording
  // changes moved Phase 0 accuracy a lot.
  it("matches the reviewed wording", () => {
    expect(ExpiryPrompt).toMatchSnapshot();
    expect(MaxReplyTokens).toBe(96);
  });

  it("contains no example dates, which the model would copy", () => {
    expect(ExpiryPrompt).not.toMatch(/\d/);
  });
});
