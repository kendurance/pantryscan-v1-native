import { router } from "expo-router";
import { useState } from "react";
import { StyleSheet } from "react-native";

import { Button } from "./button";
import { ExpiryDateField } from "./expiry-date-field";
import { ThemedView } from "./themed-view";

import type { Product } from "@/api/open-food-facts";
import { useAddToPantry } from "@/api/queries";
import { Icons } from "@/constants/icons";
import { Spacing } from "@/constants/theme";
import { usePreferences } from "@/hooks/use-preferences";
import { notificationsSupported } from "@/lib/notifications";
import { formatReminderTime, leadDaysPhrase } from "@/lib/reminders";
import { toast } from "@/lib/toast";

export function AddToPantry({ product }: { product: Product }) {
  const [expiresOn, setExpiresOn] = useState<string | undefined>(undefined);
  const { mutate, isPending } = useAddToPantry();
  const { preferences } = usePreferences();

  const handleAdd = () => {
    mutate(
      {
        barcode: product.code,
        name: product.name,
        brand: product.brand,
        quantity: product.quantity,
        imageUrl: product.imageUrl,
        expiresOn,
      },
      {
        onSuccess: () => {
          toast.success("Added to pantry", product.name);
          // The optimistic update already shows the row, so returning to the
          // list immediately is safe and saves a tap.
          router.replace("/");
        },
        onError: (mutationError) => {
          toast.error("Couldn't add this item", mutationError.message);
        },
      },
    );
  };

  return (
    <ThemedView style={styles.container}>
      <ExpiryDateField
        value={expiresOn}
        onChange={setExpiresOn}
        // Only promise a reminder where one can actually be scheduled: web and
        // Android Expo Go have no local notifications.
        helperText={
          notificationsSupported
            ? `We'll remind you ${leadDaysPhrase(preferences.reminderLeadDays)} it expires, at ${formatReminderTime(preferences.reminderTime)}.`
            : undefined
        }
      />

      <Button
        variant="primary"
        icon={Icons.add}
        label="Add to pantry"
        loading={isPending}
        onPress={handleAdd}
      />
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: Spacing.three,
  },
});
