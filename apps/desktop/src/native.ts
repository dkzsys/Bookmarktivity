import { invoke } from "@tauri-apps/api/core";
import type { ProfileData } from "@bookmarktivity/core";

export type BrowserId = "edge" | "chrome" | "brave" | "firefox" | "safari";

export const browserNames: Record<BrowserId, string> = { edge: "Microsoft Edge", chrome: "Google Chrome", brave: "Brave", firefox: "Firefox", safari: "Safari" };
export const browserShortNames: Record<BrowserId, string> = { edge: "Edge", chrome: "Chrome", brave: "Brave", firefox: "Firefox", safari: "Safari" };
export const directoryHints: Record<BrowserId, string> = {
  edge: "For a custom location, use the parent of the profile directory shown at edge://version.",
  chrome: "For a custom location, use the parent of the profile directory shown at chrome://version.",
  brave: "For a custom location, use the parent of the profile directory shown at brave://version.",
  firefox: "For a custom location, use the folder containing profiles.ini, or the parent of the profile Root Directory shown at about:profiles.",
  safari: "Safari keeps one bookmark collection per user. For a custom location, use the folder containing Bookmarks.plist."
};
// Safari has never shipped for Linux, so its section is not offered there.
export const browserIds: BrowserId[] = ["edge", "chrome", "brave", "firefox", ...(/Linux/.test(navigator.platform) ? [] : ["safari" as const])];

export interface BrowserProfile {
  id: string;
  folderId: string;
  name: string;
  browserId: BrowserId;
  userDataDir: string;
}
export interface Preferences {
  enabledProfileIds: string[];
  edgeUserDataDir: string | null;
  chromeUserDataDir: string | null;
  braveUserDataDir: string | null;
  firefoxUserDataDir?: string | null;
  safariUserDataDir?: string | null;
  shortcuts?: Record<string, string>;
  theme?: "light" | "dark";
  /** The local folder Copy To used last, offered first next time. */
  copyTargetId?: string | null;
  /** Profile groups (Local included) in the user's order; sets Cmd+1–9. Ids not currently found are kept. */
  profileOrder?: string[];
  /** Local and the browsers in the user's order; each browser's profiles stay together. */
  browserOrder?: string[];
  /** Present only when a damaged preferences file was set aside on load. */
  recoveryNotice?: string;
}
export const inTauri = "__TAURI_INTERNALS__" in window;

export const native = {
  loadPreferences: () => invoke<Preferences>("load_preferences"),
  savePreferences: (preferences: Preferences) => invoke<void>("save_preferences", { preferences }),
  discoverProfiles: (browserId: BrowserId, userDataDir: string | null) => invoke<BrowserProfile[]>("discover_profiles", { browserId, userDataDir }),
  chooseUserDataDir: (browserId: BrowserId) => invoke<string | null>("choose_user_data_dir", { browserId }),
  openFullDiskAccessSettings: () => invoke<void>("open_full_disk_access_settings"),
  readProfile: (profileId: string) => invoke<ProfileData>("read_profile", { profileId }),
  retryKeyAccess: () => invoke<void>("retry_key_access"),
  openBookmark: (url: string) => invoke<void>("open_bookmark", { url })
};

const macHost = /Mac/.test(navigator.platform);

/** Calls `handler` when Edit › Undo or Edit › Redo is chosen in the macOS menu; resolves to a function that stops listening. */
export type HistoryMenuListener = (handler: (direction: "undo" | "redo") => void) => Promise<() => void>;

export const onHistoryMenu: HistoryMenuListener = async handler => {
  if (!inTauri || !macHost) return () => {};
  const { listen } = await import("@tauri-apps/api/event");
  return listen<"undo" | "redo">("history-menu", event => handler(event.payload));
};

/** Shows the Undo and Redo shortcuts (such as "Meta+Z") on the macOS Edit menu items. */
export function setHistoryShortcuts(undo: string, redo: string): Promise<void> {
  if (!inTauri || !macHost) return Promise.resolve();
  return invoke("set_history_shortcuts", { undo, redo });
}
