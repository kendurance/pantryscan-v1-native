import { render, screen } from "@testing-library/react-native";

import { FieldLabel } from "./field-label";

describe("FieldLabel", () => {
  it("renders its text", async () => {
    await render(<FieldLabel>Expires on</FieldLabel>);

    expect(screen.getByText("Expires on")).toBeTruthy();
  });

  it("is announced as a heading when used for a section", async () => {
    await render(<FieldLabel heading>Reminders</FieldLabel>);

    expect(screen.getByRole("header", { name: "Reminders" })).toBeTruthy();
  });
});
