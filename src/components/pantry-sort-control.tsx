import { Pressable, StyleSheet, View } from "react-native";

import { Icon } from "./icon";
import { ThemedText } from "./themed-text";
import { ThemedView } from "./themed-view";

import { Icons } from "@/constants/icons";
import { Spacing } from "@/constants/theme";
import type { PantrySort, PantrySortField } from "@/db/pantry";

const SortFields: { field: PantrySortField; label: string }[] = [
  { field: "expiry", label: "Expiry" },
  { field: "name", label: "Name" },
  { field: "brand", label: "Brand" },
  { field: "added", label: "Added" },
];

/**
 * What each direction means in plain language. "Ascending" is meaningless to
 * read at a glance. "Soonest first" says what the list will actually do.
 */
const DirectionLabel: Record<PantrySortField, { asc: string; desc: string }> = {
  expiry: { asc: "Soonest", desc: "Latest" },
  name: { asc: "A–Z", desc: "Z–A" },
  brand: { asc: "A–Z", desc: "Z–A" },
  added: { asc: "Oldest", desc: "Newest" },
};

/**
 * Sort chips. The row wraps rather than scrolling sideways: on common phone
 * widths all four fit on one line, and on narrow ones the overflow drops to a
 * second line instead of being clipped with no hint that it scrolls.
 */
export function PantrySortControl({
  sort,
  onChange,
}: {
  sort: PantrySort;
  onChange: (sort: PantrySort) => void;
}) {
  const directions = DirectionLabel[sort.field];
  const isAscending = sort.direction === "asc";

  return (
    <View style={styles.row}>
      {SortFields.map(({ field, label }) => {
        const isActive = sort.field === field;
        const directionText = isAscending ? directions.asc : directions.desc;
        return (
          <Pressable
            key={field}
            accessibilityRole="button"
            accessibilityState={{ selected: isActive }}
            accessibilityLabel={
              isActive
                ? `Sort by ${label}, ${directionText}`
                : `Sort by ${label}`
            }
            accessibilityHint={
              isActive ? "Reverses the sort direction" : undefined
            }
            // Tapping the active field flips direction; tapping another
            // switches to it, starting from ascending.
            onPress={() =>
              onChange({
                field,
                direction: isActive && isAscending ? "desc" : "asc",
              })
            }
            // The chip is drawn 36pt tall to keep the row compact; the slop
            // brings the touch target up to 44pt.
            hitSlop={4}
            style={({ pressed }) => pressed && styles.pressed}
          >
            <ThemedView
              type={isActive ? "backgroundSelected" : "backgroundElement"}
              style={styles.chip}
            >
              <ThemedText
                type={isActive ? "smallBold" : "small"}
                themeColor={isActive ? "text" : "textSecondary"}
              >
                {label}
              </ThemedText>
              {isActive && (
                <>
                  <Icon
                    name={isAscending ? Icons.arrowUp : Icons.arrowDown}
                    size={14}
                  />
                  <ThemedText type="small">{directionText}</ThemedText>
                </>
              )}
            </ThemedView>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.two,
    paddingBottom: Spacing.three,
  },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.one,
    minHeight: 36,
    paddingHorizontal: Spacing.three - Spacing.one,
    borderRadius: Spacing.three,
  },
  pressed: {
    opacity: 0.7,
  },
});
