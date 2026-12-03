import type { IconName } from "@/components/icon";

/**
 * Every symbol the app uses, paired across platforms in one place so the same
 * concept always gets the same glyph. iOS names are SF Symbols; Android and
 * web names are Material Symbols.
 */
export const Icons = {
  add: { ios: "plus", android: "add" },
  arrowDown: { ios: "arrow.down", android: "arrow_downward" },
  arrowUp: { ios: "arrow.up", android: "arrow_upward" },
  calendar: { ios: "calendar", android: "calendar_today" },
  camera: { ios: "camera", android: "photo_camera" },
  check: { ios: "checkmark", android: "check" },
  chevronDown: { ios: "chevron.down", android: "expand_more" },
  clear: { ios: "xmark", android: "close" },
  clock: { ios: "clock", android: "schedule" },
  edit: { ios: "pencil", android: "edit" },
  expired: { ios: "exclamationmark.circle", android: "error" },
  external: { ios: "arrow.up.right.square", android: "open_in_new" },
  flashlight: { ios: "flashlight.on.fill", android: "flashlight_on" },
  noDate: { ios: "calendar.badge.exclamationmark", android: "event_busy" },
  notifications: { ios: "bell", android: "notifications" },
  notificationsOff: { ios: "bell.slash", android: "notifications_off" },
  product: { ios: "shippingbox", android: "grocery" },
  refresh: { ios: "arrow.clockwise", android: "refresh" },
  remove: { ios: "trash", android: "delete" },
  scan: { ios: "barcode.viewfinder", android: "barcode_scanner" },
  send: { ios: "paperplane", android: "send" },
  settings: { ios: "gearshape", android: "settings" },
  zoomIn: { ios: "plus.magnifyingglass", android: "zoom_in" },
  zoomOut: { ios: "minus.magnifyingglass", android: "zoom_out" },
} as const satisfies Record<string, IconName>;
