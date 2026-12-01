import { confirm as confirmWeb } from "./confirm.web";

describe("confirm (web)", () => {
  const originalWindow = globalThis.window;

  afterEach(() => {
    globalThis.window = originalWindow;
  });

  function stubWindowConfirm(answer: boolean) {
    const windowConfirm = jest.fn(() => answer);
    globalThis.window = { confirm: windowConfirm } as unknown as Window &
      typeof globalThis;
    return windowConfirm;
  }

  it("passes the title and message to the browser dialog", async () => {
    const windowConfirm = stubWindowConfirm(true);

    await expect(
      confirmWeb({
        title: "Remove Nutella?",
        message: "Its expiry reminder will be cancelled too.",
        confirmLabel: "Remove",
      }),
    ).resolves.toBe(true);
    expect(windowConfirm).toHaveBeenCalledWith(
      "Remove Nutella?\n\nIts expiry reminder will be cancelled too.",
    );
  });

  it("resolves false when the browser dialog is cancelled", async () => {
    stubWindowConfirm(false);

    await expect(
      confirmWeb({ title: "Remove Nutella?", confirmLabel: "Remove" }),
    ).resolves.toBe(false);
  });
});
