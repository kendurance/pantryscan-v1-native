import { Alert, type AlertButton } from "react-native";

import { confirm } from "./confirm";

type AlertArgs = [
  string,
  string | undefined,
  AlertButton[],
  { onDismiss?: () => void },
];

function lastAlert(): AlertArgs {
  const calls = (Alert.alert as jest.Mock).mock.calls;
  return calls[calls.length - 1] as AlertArgs;
}

function pressButton(label: string) {
  const [, , buttons] = lastAlert();
  buttons.find((button) => button.text === label)?.onPress?.();
}

beforeEach(() => {
  jest.spyOn(Alert, "alert").mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe("confirm (native)", () => {
  const options = {
    title: "Remove Nutella?",
    message: "Its expiry reminder will be cancelled too.",
    confirmLabel: "Remove",
    destructive: true,
  };

  it("shows the title, message, and a destructive confirm button", () => {
    void confirm(options);

    const [title, message, buttons] = lastAlert();
    expect(title).toBe("Remove Nutella?");
    expect(message).toBe("Its expiry reminder will be cancelled too.");
    expect(buttons).toEqual([
      expect.objectContaining({ text: "Cancel", style: "cancel" }),
      expect.objectContaining({ text: "Remove", style: "destructive" }),
    ]);
  });

  it("resolves true when confirmed", async () => {
    const result = confirm(options);
    pressButton("Remove");
    await expect(result).resolves.toBe(true);
  });

  it("resolves false when cancelled", async () => {
    const result = confirm(options);
    pressButton("Cancel");
    await expect(result).resolves.toBe(false);
  });

  it("resolves false when dismissed without a button press", async () => {
    const result = confirm(options);
    lastAlert()[3].onDismiss?.();
    await expect(result).resolves.toBe(false);
  });

  it("uses a default-styled button when not destructive", () => {
    void confirm({ title: "Continue?", confirmLabel: "OK" });

    expect(lastAlert()[2][1]).toEqual(
      expect.objectContaining({ text: "OK", style: "default" }),
    );
  });
});
