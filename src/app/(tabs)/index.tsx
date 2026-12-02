import { Image } from "expo-image";
import { Link } from "expo-router";
import { useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  SectionList,
  StyleSheet,
  View,
} from "react-native";
import ReanimatedSwipeable, {
  type SwipeableMethods,
} from "react-native-gesture-handler/ReanimatedSwipeable";
import { SafeAreaView } from "react-native-safe-area-context";

import {
  usePantryItems,
  useRemoveFromPantry,
  useUpdatePantryExpiry,
} from "@/api/queries";
import { AppBackground } from "@/components/app-background";
import { Button } from "@/components/button";
import { ExpiryDateField } from "@/components/expiry-date-field";
import { FieldLabel } from "@/components/field-label";
import { Icon, type IconName } from "@/components/icon";
import { PantrySortControl } from "@/components/pantry-sort-control";
import type { PantryItem, PantrySort } from "@/db/pantry";
import { confirm } from "@/lib/confirm";
import { expiryStatus, type ExpiryTone } from "@/lib/expiry-status";
import { daysUntil } from "@/lib/iso-date";
import { toast } from "@/lib/toast";

import { ThemedText } from "@/components/themed-text";
import { ThemedView } from "@/components/themed-view";
import { Icons } from "@/constants/icons";
import {
  BottomTabInset,
  Colors,
  MaxContentWidth,
  Spacing,
  type ThemeColor,
} from "@/constants/theme";
import { UndoWindowMs, useDeferredRemoval } from "@/hooks/use-deferred-removal";
import { usePreferences } from "@/hooks/use-preferences";
import { useTheme } from "@/hooks/use-theme";

type PantrySection = { title: string | null; data: PantryItem[] };

/**
 * When sorting by expiry, expired items get their own section at the top
 * (in either direction), so they are never lost in the middle of the list.
 * Any other sort is one untitled section.
 */
function buildSections(items: PantryItem[], sort: PantrySort): PantrySection[] {
  if (items.length === 0) return [];
  if (sort.field !== "expiry") return [{ title: null, data: items }];

  const expired = items.filter(
    (item) => item.expiresOn && daysUntil(item.expiresOn) < 0,
  );
  if (expired.length === 0) return [{ title: null, data: items }];

  const rest = items.filter((item) => !expired.includes(item));
  return [
    { title: "Expired", data: expired },
    ...(rest.length > 0 ? [{ title: "Not expired", data: rest }] : []),
  ];
}

export default function PantryScreen() {
  const { preferences, setPreference } = usePreferences();
  const sort = preferences.pantrySort;
  const { data: items, isPending } = usePantryItems(sort);
  const { mutate: remove } = useRemoveFromPantry();

  const { hiddenIds, scheduleRemoval } = useDeferredRemoval((item, onSettled) =>
    remove(item.id, {
      onSettled,
      onError: (error) =>
        toast.error(`Couldn't remove ${item.name}`, error.message),
    }),
  );

  const visibleItems = (items ?? []).filter((item) => !hiddenIds.has(item.id));
  const hasItems = visibleItems.length > 0;
  const sections = buildSections(visibleItems, sort);

  /**
   * Confirms, then removes: after an undo window when that setting is on,
   * otherwise straight away. Resolves whether the item is going, so a swiped
   * row knows to spring back when the dialog is cancelled.
   */
  const requestRemove = async (item: PantryItem): Promise<boolean> => {
    const confirmed = await confirm({
      title: `Remove ${item.name}?`,
      // Only mention the reminder when there is one: items without a date,
      // and runtimes without notifications, never scheduled one.
      message: item.notificationId
        ? "Its expiry reminder will be cancelled too."
        : undefined,
      confirmLabel: "Remove",
      destructive: true,
    });
    if (!confirmed) return false;

    if (preferences.undoRemove) {
      const undo = scheduleRemoval(item);
      toast.undo(`Removed ${item.name}`, undo, UndoWindowMs);
    } else {
      remove(item.id, {
        onSuccess: () => toast.success(`Removed ${item.name}`),
        onError: (error) =>
          toast.error("Couldn't remove this item", error.message),
      });
    }
    return true;
  };

  return (
    <AppBackground>
      <ThemedView style={styles.container}>
        <SafeAreaView style={styles.safeArea}>
          <View style={styles.header}>
            <ThemedText type="subtitle">Pantry</ThemedText>
            <Link href="/settings" asChild>
              <Button
                variant="ghost"
                iconOnly
                icon={Icons.settings}
                accessibilityLabel="Settings"
              />
            </Link>
          </View>

          {/* Hidden until there is something to sort. The control would just
              be noise above an empty state. */}
          {hasItems && (
            <PantrySortControl
              sort={sort}
              onChange={(next) => setPreference("pantrySort", next)}
            />
          )}

          {isPending ? (
            <ThemedView style={styles.centered}>
              <ActivityIndicator />
            </ThemedView>
          ) : (
            <SectionList
              sections={sections}
              keyExtractor={(item) => String(item.id)}
              stickySectionHeadersEnabled={false}
              // `flexGrow` only when empty: it lets the empty state fill the
              // screen, but would otherwise stretch a short list's spacing.
              contentContainerStyle={[
                styles.list,
                !hasItems && styles.listEmpty,
              ]}
              ListEmptyComponent={<EmptyState />}
              renderSectionHeader={({ section }) =>
                section.title ? (
                  <FieldLabel heading style={styles.sectionHeader}>
                    {section.title}
                  </FieldLabel>
                ) : null
              }
              renderItem={({ item }) => (
                <PantryRow item={item} onRemove={requestRemove} />
              )}
            />
          )}
        </SafeAreaView>
      </ThemedView>
    </AppBackground>
  );
}

function EmptyState() {
  return (
    <ThemedView style={styles.emptyBackground}>
      <Icon name={Icons.scan} size={64} themeColor="textSecondary" />
      <ThemedText themeColor="textSecondary" style={styles.centeredText}>
        Nothing here yet. Scan a barcode to add your first item.
      </ThemedText>
      <Link href="/scan" asChild>
        <Button variant="primary" icon={Icons.scan} label="Scan a barcode" />
      </Link>
    </ThemedView>
  );
}

const ExpiryTones: Record<ExpiryTone, { icon: IconName; color: ThemeColor }> = {
  expired: { icon: Icons.expired, color: "danger" },
  soon: { icon: Icons.clock, color: "warning" },
  later: { icon: Icons.calendar, color: "textSecondary" },
  none: { icon: Icons.noDate, color: "textSecondary" },
};

/** Revealed behind a row as it is swiped left. */
function SwipeRemoveAction() {
  return (
    <View style={styles.swipeAction}>
      <Icon name={Icons.remove} themeColor="onAccent" />
      <ThemedText type="smallBold" style={styles.swipeActionText}>
        Remove
      </ThemedText>
    </View>
  );
}

function PantryRow({
  item,
  onRemove,
}: {
  item: PantryItem;
  onRemove: (item: PantryItem) => Promise<boolean>;
}) {
  const { mutate: updateExpiry } = useUpdatePantryExpiry();
  const [isEditing, setIsEditing] = useState(false);
  const swipeableRef = useRef<SwipeableMethods>(null);
  const theme = useTheme();
  const { preferences } = usePreferences();
  // The same lead time as the reminder, so "soon" means "reminder is due".
  const expiry = expiryStatus(item.expiresOn, preferences.reminderLeadDays);
  const tone = ExpiryTones[expiry.tone];
  // Optimistically-added rows carry a negative sentinel id until the insert
  // settles; mutating one would target a row that does not exist yet.
  const isPendingRow = item.id < 0;

  /** Swiping all the way goes through the same confirmation as the trash. */
  const handleSwipeOpen = async () => {
    const removing = await onRemove(item);
    if (!removing) swipeableRef.current?.close();
  };

  return (
    <ReanimatedSwipeable
      ref={swipeableRef}
      enabled={!isPendingRow}
      friction={2}
      rightThreshold={96}
      overshootRight={false}
      renderRightActions={() => <SwipeRemoveAction />}
      onSwipeableOpen={() => void handleSwipeOpen()}
      containerStyle={styles.swipeContainer}
    >
      <ThemedView type="backgroundElement" style={styles.row}>
        <ThemedView style={styles.rowMain}>
          {item.imageUrl ? (
            <Image
              source={{ uri: item.imageUrl }}
              style={styles.thumbnail}
              contentFit="contain"
              cachePolicy="memory-disk"
              accessibilityLabel={item.name}
            />
          ) : (
            <ThemedView
              type="backgroundSelected"
              style={[styles.thumbnail, styles.thumbnailPlaceholder]}
            >
              <Icon name={Icons.product} size={24} themeColor="textSecondary" />
            </ThemedView>
          )}

          <ThemedView style={styles.rowBody}>
            <ThemedText type="smallBold" numberOfLines={1}>
              {item.name}
            </ThemedText>
            {item.brand && (
              <ThemedText
                type="small"
                themeColor="textSecondary"
                numberOfLines={1}
              >
                {item.brand}
              </ThemedText>
            )}

            {/* Tapping the expiry line is a larger, more discoverable target
              for the same action as the pencil. */}
            <Pressable
              onPress={() => setIsEditing(true)}
              disabled={isPendingRow}
              accessibilityRole="button"
              accessibilityLabel={expiry.text}
              accessibilityHint="Changes the expiry date"
              style={({ pressed }) => [
                styles.expiryLine,
                pressed && styles.pressed,
              ]}
            >
              <Icon name={tone.icon} size={16} themeColor={tone.color} />
              <ThemedText type="small" themeColor={tone.color}>
                {expiry.text}
              </ThemedText>
            </Pressable>
          </ThemedView>

          <View style={styles.rowActions}>
            <Button
              variant="ghost"
              iconOnly
              icon={isEditing ? Icons.check : Icons.edit}
              accessibilityLabel={
                isEditing ? "Done" : `Change expiry date for ${item.name}`
              }
              onPress={() => setIsEditing((editing) => !editing)}
              disabled={isPendingRow}
            />
            <Button
              variant="destructive"
              iconOnly
              icon={Icons.remove}
              accessibilityLabel={`Remove ${item.name}`}
              onPress={() => void onRemove(item)}
              disabled={isPendingRow}
            />
          </View>
        </ThemedView>

        {isEditing && (
          <View
            style={[
              styles.editArea,
              { borderTopColor: `${theme.textSecondary}33` },
            ]}
          >
            <ExpiryDateField
              value={item.expiresOn}
              onChange={(expiresOn) => {
                setIsEditing(false);
                updateExpiry({ id: item.id, expiresOn });
              }}
            />
          </View>
        )}
      </ThemedView>
    </ReanimatedSwipeable>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    flexDirection: "row",
    justifyContent: "center",
    // Transparent so the app-wide pantry backdrop shows through.
    backgroundColor: "transparent",
  },
  safeArea: {
    flex: 1,
    alignSelf: "stretch",
    paddingHorizontal: Spacing.four,
    maxWidth: MaxContentWidth,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: Spacing.four,
    paddingBottom: Spacing.three,
  },
  list: {
    gap: Spacing.two,
    paddingBottom: BottomTabInset + Spacing.four,
  },
  listEmpty: {
    flexGrow: 1,
  },
  sectionHeader: {
    paddingTop: Spacing.two,
  },
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: Spacing.three,
    paddingVertical: Spacing.six,
  },
  centeredText: {
    textAlign: "center",
  },
  emptyBackground: {
    flex: 1,
    width: "100%",
    alignSelf: "stretch",
    alignItems: "center",
    justifyContent: "center",
    gap: Spacing.three,
    paddingHorizontal: Spacing.four,
    minHeight: 360,
    backgroundColor: "transparent",
  },
  swipeContainer: {
    borderRadius: Spacing.three,
  },
  swipeAction: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: Spacing.two,
    paddingHorizontal: Spacing.four,
    borderRadius: Spacing.three,
    // Fixed rather than themed: white on the light-scheme red reads well in
    // both schemes, while the dark-scheme `danger` is a pale pink.
    backgroundColor: Colors.light.danger,
    minWidth: 140,
  },
  swipeActionText: {
    color: Colors.light.onAccent,
  },
  row: {
    gap: Spacing.three,
    paddingVertical: Spacing.one,
    paddingHorizontal: Spacing.three,
    borderRadius: Spacing.three,
  },
  rowMain: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.three,
    backgroundColor: "transparent",
  },
  thumbnail: {
    width: 48,
    height: 48,
    borderRadius: Spacing.two,
  },
  thumbnailPlaceholder: {
    alignItems: "center",
    justifyContent: "center",
  },
  expiryLine: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: Spacing.one,
  },
  rowBody: {
    flex: 1,
    gap: Spacing.half,
    backgroundColor: "transparent",
  },
  // Stacked rather than side by side: a column of two 44pt targets keeps the
  // trash further from the pencil than a row would.
  rowActions: {
    alignItems: "center",
  },
  editArea: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: Spacing.three,
  },
  pressed: {
    opacity: 0.7,
  },
});
