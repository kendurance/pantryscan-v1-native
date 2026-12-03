import { router, useLocalSearchParams } from "expo-router";

import { ScanExpiryFlow } from "@/components/scan-expiry/scan-expiry-flow";
import { setScanOutcome } from "@/lib/expiry-reader/scan-requests";

/**
 * Scan an expiry date from the label. Opened only by `ExpiryDateField`, with
 * the request id its result is returned under (see `scan-requests.ts`).
 */
export default function ScanExpiryScreen() {
  const { requestId } = useLocalSearchParams<{ requestId?: string }>();

  return (
    <ScanExpiryFlow
      onClose={(outcome) => {
        if (outcome && requestId) setScanOutcome(requestId, outcome);
        router.back();
      }}
    />
  );
}
