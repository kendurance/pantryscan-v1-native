import { useEffect } from "react";
import { Alert } from "react-native";

import { takeNotice } from "@/lib/expiry-reader/sentinel";

/**
 * Tells the user, once, that smart date reading stepped down by itself
 * because it closed the app (D6). Used in the root layout.
 */
export function useSmartDateNotice(): void {
  useEffect(() => {
    const notice = takeNotice();
    if (notice) Alert.alert(notice.title, notice.message);
  }, []);
}
