import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { router } from "expo-router";

import { ExpiryDateField } from "./expiry-date-field";

import { getSmartDateSupport } from "@/lib/expiry-reader/capability";
import { setScanOutcome } from "@/lib/expiry-reader/scan-requests";
import { resetPreferencesForTests, setPreference } from "@/lib/preferences";
import { preferencesStorage } from "@/lib/preferences-storage";

/** The field's latest focus callback: tests call it to "return" to the screen. */
let mockFocus: (() => void) | undefined;

jest.mock("expo-router", () => ({
  router: { push: jest.fn() },
  useFocusEffect: (callback: () => void) => {
    mockFocus = callback;
  },
}));

jest.mock("@/lib/expiry-reader/capability", () => ({
  getSmartDateSupport: jest.fn(),
}));

// The native picker shows the date it opened on, so tests can read it.
jest.mock("@expo/ui/community/datetime-picker", () => ({
  DateTimePicker: ({ value }: { value: Date }) => {
    const { Text: MockText } = jest.requireActual("react-native");
    return <MockText>{`Picker on ${value.toDateString()}`}</MockText>;
  },
}));

const onChange = jest.fn();

async function renderField() {
  await render(<ExpiryDateField value={undefined} onChange={onChange} />);
}

/** Opens the scanner, has it return `outcome`, and refocuses the field. */
async function scanReturning(outcome: Parameters<typeof setScanOutcome>[1]) {
  await fireEvent.press(screen.getByLabelText("Scan date"));
  const route = jest.mocked(router.push).mock.calls[0][0] as unknown as {
    params: { requestId: string };
  };
  setScanOutcome(route.params.requestId, outcome);
  await act(async () => mockFocus?.());
}

beforeEach(() => {
  jest.clearAllMocks();
  (preferencesStorage as unknown as { clear: () => void }).clear();
  resetPreferencesForTests();
  jest
    .mocked(getSmartDateSupport)
    .mockReturnValue({ supported: true, allowedModels: ["standard"] });
});

describe("ExpiryDateField scanning", () => {
  it("offers Scan on a supported phone with the feature on", async () => {
    await renderField();

    await fireEvent.press(screen.getByLabelText("Scan date"));

    expect(router.push).toHaveBeenCalledWith({
      pathname: "/scan-expiry",
      params: { requestId: expect.any(String) },
    });
  });

  it("looks as it did before when the feature is off", async () => {
    setPreference("smartDateReading", false);
    await renderField();

    expect(screen.queryByLabelText("Scan date")).toBeNull();
  });

  it("looks as it did before on an unsupported phone", async () => {
    jest
      .mocked(getSmartDateSupport)
      .mockReturnValue({
        supported: false,
        reason: "memory",
        allowedModels: [],
      });
    await renderField();

    expect(screen.queryByLabelText("Scan date")).toBeNull();
  });

  it("sets a confirmed date", async () => {
    await renderField();

    await scanReturning({ kind: "date", date: "2027-05-28" });

    expect(onChange).toHaveBeenCalledWith("2027-05-28");
  });

  it("opens the picker on the read date for Adjust", async () => {
    await renderField();

    await scanReturning({ kind: "adjust", date: "2027-05-19" });

    expect(screen.getByText("Picker on Wed May 19 2027")).toBeTruthy();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("opens the picker as usual for Pick manually", async () => {
    await renderField();

    await scanReturning({ kind: "pick" });

    expect(screen.getByText(/^Picker on /)).toBeTruthy();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("does nothing when the scan was closed without a result", async () => {
    await renderField();
    await fireEvent.press(screen.getByLabelText("Scan date"));

    await act(async () => mockFocus?.());

    expect(onChange).not.toHaveBeenCalled();
    expect(screen.queryByText(/^Picker on /)).toBeNull();
  });
});
