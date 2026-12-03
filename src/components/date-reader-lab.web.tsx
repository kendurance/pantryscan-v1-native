import { LabScreen } from "./lab-screen";

/**
 * Web stand-in for `date-reader-lab.tsx`. The model runs only on a phone, and
 * importing the native library here would break the static web export. The
 * Labs list hides this lab on web; this covers a direct link.
 */
export function DateReaderLab() {
  return (
    <LabScreen
      title="Date reader"
      description="Reading dates with an on-device model needs the Android or iOS app. It is not available on the web."
    >
      {null}
    </LabScreen>
  );
}
