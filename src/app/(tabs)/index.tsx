import { Image } from "expo-image";
import { Link } from "expo-router";
import { useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import {
  usePantryItems,
  useRemoveFromPantry,
  useUpdatePantryExpiry,
} from "@/api/queries";
import { AppBackground } from "@/components/app-background";
import { Button } from "@/components/button";
import { ExpiryDateField } from "@/components/expiry-date-field";
import { Icon, type IconName } from "@/components/icon";
import { PantrySortControl } from "@/components/pantry-sort-control";
import { DefaultPantrySort, type PantryItem, type PantrySort } from "@/db/pantry";
import { confirm } from "@/lib/confirm";
import { expiryStatus, type ExpiryTone } from "@/lib/expiry-status";
import { toast } from "@/lib/toast";

import { ThemedText } from "@/components/themed-text";
import { ThemedView } from "@/components/themed-view";
import { Icons } from "@/constants/icons";
import {
  BottomTabInset,
  MaxContentWidth,
  Spacing,
  type ThemeColor,
} from "@/constants/theme";
import { usePreferences } from "@/hooks/use-preferences";
import { useTheme } from "@/hooks/use-theme";

export default function PantryScreen() {
  const [sort, setSort] = useState<PantrySort>(DefaultPantrySort);
  const { data: items, isPending } = usePantryItems(sort);
  const hasItems = (items?.length ?? 0) > 0;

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
          {hasItems && <PantrySortControl sort={sort} onChange={setSort} />}

          {isPending ? (
            <ThemedView style={styles.centered}>
              <ActivityIndicator />
            </ThemedView>
          ) : (
            <FlatList
              data={items}
              keyExtractor={(item) => String(item.id)}
              // `flexGrow` only when empty: it lets the empty state fill the
              // screen, but would otherwise stretch a short list's spacing.
              contentContainerStyle={[
                styles.list,
                !hasItems && styles.listEmpty,
              ]}
              ListEmptyComponent={<EmptyState />}
              renderItem={({ item }) => <PantryRow item={item} />}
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

function PantryRow({ item }: { item: PantryItem }) {
  const { mutate: remove } = useRemoveFromPantry();
  const { mutate: updateExpiry } = useUpdatePantryExpiry();
  const [isEditing, setIsEditing] = useState(false);
  const theme = useTheme();
  const { preferences } = usePreferences();
  // The same lead time as the reminder, so "soon" means "reminder is due".
  const expiry = expiryStatus(item.expiresOn, preferences.reminderLeadDays);
  const tone = ExpiryTones[expiry.tone];
  // Optimistically-added rows carry a negative sentinel id until the insert
  // settles; mutating one would target a row that does not exist yet.
  const isPendingRow = item.id < 0;

  const handleRemove = async () => {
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
    if (!confirmed) return;

    remove(item.id, {
      onSuccess: () => toast.success(`Removed ${item.name}`),
      onError: (error) => toast.error("Couldn't remove this item", error.message),
    });
  };

  return (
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
            onPress={handleRemove}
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
  row: {
    gap: Spacing.three,
    padding: Spacing.three,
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
