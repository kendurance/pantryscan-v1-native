import { fireEvent, render, screen } from "@testing-library/react-native";

import { Button } from "./button";

const Trash = { ios: "trash", android: "delete" } as const;

describe("Button", () => {
  it("renders its label and is announced as a button", async () => {
    await render(<Button label="Add to pantry" onPress={() => {}} />);

    expect(screen.getByRole("button", { name: "Add to pantry" })).toBeTruthy();
  });

  it("calls onPress when pressed", async () => {
    const onPress = jest.fn();
    await render(<Button label="Try again" onPress={onPress} />);

    await fireEvent.press(screen.getByRole("button", { name: "Try again" }));

    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("does not call onPress while disabled", async () => {
    const onPress = jest.fn();
    await render(<Button label="Save" disabled onPress={onPress} />);

    await fireEvent.press(screen.getByRole("button", { name: "Save" }));

    expect(onPress).not.toHaveBeenCalled();
  });

  it("uses the accessibility label for an icon-only button", async () => {
    await render(
      <Button
        iconOnly
        icon={Trash}
        variant="destructive"
        accessibilityLabel="Remove Nutella"
        onPress={() => {}}
      />,
    );

    expect(screen.getByRole("button", { name: "Remove Nutella" })).toBeTruthy();
  });
});
