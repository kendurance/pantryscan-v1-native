import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";

import PantryScreen from "@/app/(tabs)/index";
import type { PantryItem } from "@/db/pantry";
import {
  getPreferences,
  resetPreferencesForTests,
  setPreference,
} from "@/lib/preferences";
import { preferencesStorage } from "@/lib/preferences-storage";
import {
  createQueryWrapper,
  createTestQueryClient,
} from "@/test/query-wrapper";

jest.mock("expo-router", () => ({
  Link: ({ children }: { children: React.ReactNode }) => children,
  // The date field's Scan button; not under test here.
  router: { push: jest.fn() },
  useFocusEffect: jest.fn(),
}));

const mockDb = {};
jest.mock("expo-sqlite", () => ({ useSQLiteContext: () => mockDb }));

jest.mock("@/lib/notifications", () => ({
  scheduleExpiryReminder: jest.fn().mockResolvedValue(null),
  cancelExpiryReminder: jest.fn().mockResolvedValue(undefined),
}));

jest.mock("@/db/pantry", () => ({
  ...jest.requireActual("@/db/pantry"),
  listPantryItems: jest.fn(),
  insertPantryItem: jest.fn(),
  deletePantryItem: jest.fn(),
  getPantryItem: jest.fn(),
  updatePantryItemExpiry: jest.fn(),
}));

jest.mock("@/lib/confirm", () => ({ confirm: jest.fn() }));

jest.mock("@/lib/toast", () => ({
  toast: {
    success: jest.fn(),
    error: jest.fn(),
    info: jest.fn(),
    undo: jest.fn(),
    hide: jest.fn(),
  },
}));

const { listPantryItems, getPantryItem, deletePantryItem } =
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require("@/db/pantry") as {
    listPantryItems: jest.Mock;
    getPantryItem: jest.Mock;
    deletePantryItem: jest.Mock;
  };

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { confirm } = require("@/lib/confirm") as { confirm: jest.Mock };

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { toast } = require("@/lib/toast") as {
  toast: { success: jest.Mock; undo: jest.Mock };
};

function renderScreen() {
  const Wrapper = createQueryWrapper(createTestQueryClient());
  return render(
    <Wrapper>
      <PantryScreen />
    </Wrapper>,
  );
}

/** Days from today as YYYY-MM-DD, so expiry labels are stable over time. */
function isoDaysFromNow(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  const month = `${date.getMonth() + 1}`.padStart(2, "0");
  const day = `${date.getDate()}`.padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

const baseItem: PantryItem = {
  id: 1,
  barcode: "5000112637922",
  name: "Coca Cola",
  brand: "Coca-Cola",
  addedAt: "2026-08-01T00:00:00.000Z",
};

beforeEach(() => {
  // The in-memory preferences store from the Jest setup outlives each test.
  (
    preferencesStorage as typeof preferencesStorage & { clear: () => void }
  ).clear();
  resetPreferencesForTests();
});

afterEach(() => {
  jest.useRealTimers();
  jest.clearAllMocks();
});

describe("PantryScreen", () => {
  it("renders an empty state when nothing has been added", async () => {
    listPantryItems.mockResolvedValue([]);

    await renderScreen();

    await waitFor(() =>
      expect(
        screen.getByText(
          "Nothing here yet. Scan a barcode to add your first item.",
        ),
      ).toBeTruthy(),
    );
  });

  it("renders stored items", async () => {
    listPantryItems.mockResolvedValue([baseItem]);

    await renderScreen();

    await waitFor(() => expect(screen.getByText("Coca Cola")).toBeTruthy());
    expect(screen.getByText("Coca-Cola")).toBeTruthy();
  });

  it("labels an item with no expiry date", async () => {
    listPantryItems.mockResolvedValue([baseItem]);

    await renderScreen();

    await waitFor(() => expect(screen.getByText("No expiry set")).toBeTruthy());
  });

  it("offers edit and remove as separate, labelled buttons on a row", async () => {
    listPantryItems.mockResolvedValue([baseItem]);

    await renderScreen();

    await waitFor(() =>
      expect(
        screen.getByRole("button", {
          name: "Change expiry date for Coca Cola",
        }),
      ).toBeTruthy(),
    );
    expect(
      screen.getByRole("button", { name: "Remove Coca Cola" }),
    ).toBeTruthy();
  });

  it("opens the date field from the edit button and swaps it to Done", async () => {
    listPantryItems.mockResolvedValue([baseItem]);

    await renderScreen();

    await fireEvent.press(
      await screen.findByRole("button", {
        name: "Change expiry date for Coca Cola",
      }),
    );

    expect(screen.getByText("Expires on")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Done" })).toBeTruthy();
  });

  it("opens the date field from the expiry line too", async () => {
    listPantryItems.mockResolvedValue([baseItem]);

    await renderScreen();

    await fireEvent.press(
      await screen.findByRole("button", { name: "No expiry set" }),
    );

    expect(screen.getByText("Expires on")).toBeTruthy();
  });

  it("counts down the days until expiry", async () => {
    listPantryItems.mockResolvedValue([
      { ...baseItem, expiresOn: isoDaysFromNow(5) },
    ]);

    await renderScreen();

    await waitFor(() =>
      expect(screen.getByText("Expires in 5 days")).toBeTruthy(),
    );
  });

  it("flags an item that has already expired", async () => {
    listPantryItems.mockResolvedValue([
      { ...baseItem, expiresOn: isoDaysFromNow(-1) },
    ]);

    await renderScreen();

    await waitFor(() =>
      expect(screen.getByText("Expired yesterday")).toBeTruthy(),
    );
  });

  describe("removing an item", () => {
    async function pressRemove() {
      await fireEvent.press(
        await screen.findByRole("button", { name: "Remove Coca Cola" }),
      );
    }

    it("asks for confirmation before removing", async () => {
      listPantryItems.mockResolvedValue([baseItem]);
      confirm.mockResolvedValue(false);

      await renderScreen();
      await pressRemove();

      expect(confirm).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "Remove Coca Cola?",
          confirmLabel: "Remove",
          destructive: true,
        }),
      );
    });

    it("mentions the reminder only when the item has one", async () => {
      listPantryItems.mockResolvedValue([
        { ...baseItem, expiresOn: isoDaysFromNow(5), notificationId: "n-1" },
      ]);
      confirm.mockResolvedValue(false);

      await renderScreen();
      await pressRemove();

      expect(confirm).toHaveBeenCalledWith(
        expect.objectContaining({
          message: "Its expiry reminder will be cancelled too.",
        }),
      );
    });

    it("leaves the item in place when cancelled", async () => {
      listPantryItems.mockResolvedValue([baseItem]);
      confirm.mockResolvedValue(false);

      await renderScreen();
      await pressRemove();

      expect(deletePantryItem).not.toHaveBeenCalled();
      expect(screen.getByText("Coca Cola")).toBeTruthy();
      expect(toast.success).not.toHaveBeenCalled();
    });

    it("removes straight away with a toast when undo is turned off", async () => {
      setPreference("undoRemove", false);
      listPantryItems.mockResolvedValueOnce([baseItem]).mockResolvedValue([]);
      getPantryItem.mockResolvedValue(baseItem);
      deletePantryItem.mockResolvedValue(undefined);
      confirm.mockResolvedValue(true);

      await renderScreen();
      await pressRemove();

      await waitFor(() =>
        expect(deletePantryItem).toHaveBeenCalledWith(mockDb, baseItem.id),
      );
      await waitFor(() =>
        expect(toast.success).toHaveBeenCalledWith("Removed Coca Cola"),
      );
      await waitFor(() => expect(screen.queryByText("Coca Cola")).toBeNull());
    });

    it("hides the item at once and offers undo, deleting only later", async () => {
      jest.useFakeTimers();
      listPantryItems.mockResolvedValueOnce([baseItem]).mockResolvedValue([]);
      getPantryItem.mockResolvedValue(baseItem);
      deletePantryItem.mockResolvedValue(undefined);
      confirm.mockResolvedValue(true);

      await renderScreen();
      await pressRemove();

      await waitFor(() => expect(screen.queryByText("Coca Cola")).toBeNull());
      expect(toast.undo).toHaveBeenCalledWith(
        "Removed Coca Cola",
        expect.any(Function),
        5000,
      );
      expect(deletePantryItem).not.toHaveBeenCalled();

      await jest.advanceTimersByTimeAsync(5000);

      await waitFor(() =>
        expect(deletePantryItem).toHaveBeenCalledWith(mockDb, baseItem.id),
      );
    });

    it("brings the item back when undo is tapped, and never deletes it", async () => {
      jest.useFakeTimers();
      listPantryItems.mockResolvedValue([baseItem]);
      confirm.mockResolvedValue(true);

      await renderScreen();
      await pressRemove();
      await waitFor(() => expect(screen.queryByText("Coca Cola")).toBeNull());

      const undo = toast.undo.mock.calls[0][1] as () => void;
      await act(() => undo());

      expect(screen.getByText("Coca Cola")).toBeTruthy();
      await jest.advanceTimersByTimeAsync(5000);
      expect(deletePantryItem).not.toHaveBeenCalled();
    });
  });

  describe("sorting", () => {
    it("restores the saved sort", async () => {
      setPreference("pantrySort", { field: "name", direction: "desc" });
      listPantryItems.mockResolvedValue([baseItem]);

      await renderScreen();

      await waitFor(() =>
        expect(listPantryItems).toHaveBeenCalledWith(mockDb, {
          field: "name",
          direction: "desc",
        }),
      );
    });

    it("saves a new sort choice", async () => {
      listPantryItems.mockResolvedValue([baseItem]);

      await renderScreen();
      await fireEvent.press(
        await screen.findByRole("button", { name: "Sort by Brand" }),
      );

      expect(getPreferences().pantrySort).toEqual({
        field: "brand",
        direction: "asc",
      });
    });

    it("groups expired items under their own heading when sorting by expiry", async () => {
      listPantryItems.mockResolvedValue([
        { ...baseItem, id: 1, name: "Old milk", expiresOn: isoDaysFromNow(-2) },
        {
          ...baseItem,
          id: 2,
          name: "Fresh bread",
          expiresOn: isoDaysFromNow(4),
        },
      ]);

      await renderScreen();

      await waitFor(() => expect(screen.getByText("Expired")).toBeTruthy());
      expect(screen.getByText("Not expired")).toBeTruthy();
    });

    it("shows no headings when nothing has expired", async () => {
      listPantryItems.mockResolvedValue([
        { ...baseItem, expiresOn: isoDaysFromNow(4) },
      ]);

      await renderScreen();

      await waitFor(() => expect(screen.getByText("Coca Cola")).toBeTruthy());
      expect(screen.queryByText("Expired")).toBeNull();
    });
  });
});
