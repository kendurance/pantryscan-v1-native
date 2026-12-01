import { render } from "@testing-library/react-native";

import { Icon } from "./icon";

describe("Icon", () => {
  it("renders without crashing", async () => {
    const { toJSON } = await render(
      <Icon name={{ ios: "calendar", android: "calendar_month" }} />,
    );

    expect(toJSON()).toBeTruthy();
  });
});
