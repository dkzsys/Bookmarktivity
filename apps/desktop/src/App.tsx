import { type ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  arrangeTree, bookmarkCountsByFolder, bookmarksOf, resultBookmarksUnder, type Bookmark, folderBranchIds, folderPath, fuzzyWordMatch, itemCopyText, parseQuery, type Field, type Folder, type Item, type MatchSpan,
  type ProfileData, type ScopeMode, type SearchOptions, type SearchResult, type Sort,
  emptySelection, extendSelection, isUnderSelected, pruneSelection, selectAll, selectedInOrder, selectOnly, toggleSelection, type Selection, copyRoots, copyTree
} from "@bookmarktivity/core";
import { browserIds, browserNames, browserShortNames, directoryHints, inTauri, native, onHistoryMenu as defaultOnHistoryMenu, type BrowserId, type HistoryMenuListener, type BrowserProfile, type Preferences } from "./native";
import { BrowserBadge, Icons } from "./icons";
import { ContextMenu } from "./components/ContextMenu";
import { arrange, blockOrder, fullOrder, moveAmong, moveWithinSlots, neighbour, visibleOrder } from "./profileOrder";
import { useCopyTo } from "./components/CopyToFlow";
import { copyTitle, moveTitle } from "./copyTo";
import { LocalItemDialog, type LocalDialogState, type LocalDialogValues } from "./components/LocalItemDialog";
import { LOCAL_ID, isLocal, localApi as defaultLocalApi, localSource, type LocalApi, type LocalChange, type LocalHistory } from "./local";
import { Toast, useToast, type ToastAction } from "./components/Toast";
import { menuActionsFor, selectionMenuActions, type MenuActionId, type MenuSurface } from "./resultActions";
import { ConfirmDialog, type ConfirmState } from "./components/ConfirmDialog";
import { benchmarkSample, sampleData, sampleProfiles } from "./sample";
import brandMark from "./assets/bookmarktivity-mark.svg";

const defaultPrefs: Preferences = { enabledProfileIds: [], edgeUserDataDir: null, chromeUserDataDir: null, braveUserDataDir: null, firefoxUserDataDir: null, safariUserDataDir: null, theme: "light" };
const directoryFor = (prefs: Preferences, browserId: BrowserId): string | null => ({ edge: prefs.edgeUserDataDir, chrome: prefs.chromeUserDataDir, brave: prefs.braveUserDataDir, firefox: prefs.firefoxUserDataDir, safari: prefs.safariUserDataDir })[browserId] ?? null;
const allSourcesLabel = "All enabled sources";
const defaultOptions: SearchOptions = {
  query: "", refine: "", fields: ["name", "url", "folder"], regex: false,
  scopeIds: [], scopeMode: "descendants", sort: "relevance"
};
const mac = /Mac|iPhone|iPad/.test(navigator.platform);
const fullDiskAccessHint = "On macOS, grant Bookmarktivity Full Disk Access in System Settings, then choose Find profiles or re-read.";
const needsFullDiskAccess = (message: string) => mac && /permission denied|operation not permitted|access denied/i.test(message);
const profileDiscoveryError = (error: unknown) => {
  const message = String(error);
  return needsFullDiskAccess(message) ? `${message} ${fullDiskAccessHint}` : message;
};
type ShortcutAction = "find" | "refine" | "results" | "copy" | "reveal" | "copyTo" | "moveTo" | "undo" | "redo" | "settings" | "expandAll" | "collapseAll";
const defaultBindings: Record<ShortcutAction, string> = {
  find: mac ? "Meta+F" : "Ctrl+F",
  refine: "Alt+F",
  results: mac ? "Meta+G" : "Alt+R",
  copy: mac ? "Meta+C" : "Ctrl+C",
  reveal: mac ? "Meta+L" : "Ctrl+L",
  copyTo: mac ? "Meta+Shift+C" : "Ctrl+Shift+C",
  moveTo: mac ? "Meta+Shift+M" : "Ctrl+Shift+M",
  undo: mac ? "Meta+Z" : "Ctrl+Z",
  redo: mac ? "Meta+Shift+Z" : "Ctrl+Shift+Z",
  settings: mac ? "Meta+," : "Ctrl+,",
  expandAll: mac ? "Meta+E" : "Ctrl+E",
  collapseAll: mac ? "Meta+Shift+E" : "Ctrl+Shift+E"
};
const shortcutNames: Record<ShortcutAction, string> = {
  find: "Search", refine: "Search within results", results: "Navigate to results", copy: "Copy selected URL or folder path", reveal: "Show in sidebar", copyTo: "Copy To a local folder", moveTo: "Move To a local folder", undo: "Undo a change to local folders", redo: "Redo a change to local folders", settings: "Profiles & settings",
  expandAll: "Expand all in selected folder", collapseAll: "Collapse all in selected folder"
};
/** The digit of a Cmd+digit (Ctrl+digit) chord, which goes to a profile group; undefined for any other chord. */
const profileDigitOf = (chord: string | null) => new RegExp(`^${mac ? "Meta" : "Ctrl"}\\+([0-9])$`).exec(chord ?? "")?.[1];
const labelFor = (binding: string) => binding.replace("Meta", "⌘").replace("Alt", mac ? "⌥" : "Alt").replace("Shift", "⇧").replaceAll("+", " ");
const sidebarLimits = { left: { min: 170, max: 420, initial: 238 }, right: { min: 210, max: 500, initial: 302 } } as const;
type SidebarSide = keyof typeof sidebarLimits;
type FolderSurface = MenuSurface;
type ContextMenuState = { surface: MenuSurface; id: string; x: number; y: number };
function storedSidebarWidth(side: SidebarSide): number {
  try {
    const saved = Number(window.localStorage.getItem(`bookmarktivity-${side}-sidebar-width`));
    const { min, max, initial } = sidebarLimits[side];
    return Number.isFinite(saved) && saved >= min && saved <= max ? saved : initial;
  } catch { return sidebarLimits[side].initial; }
}
/**
 * Focuses what `find` returns after `frames` animation frames (so React has rendered it), unless
 * the user has moved focus since: on a busy machine those frames can arrive after the next key
 * press or click. Focus that fell back to the page, or left an element that has since gone (a
 * closed dialog or menu), still moves.
 */
function focusLater(find: () => HTMLElement | null | undefined, frames: 1 | 2 = 1, then?: (element: HTMLElement) => void) {
  const from = document.activeElement;
  const run = (left: number) => requestAnimationFrame(() => {
    if (left > 1) { run(left - 1); return; }
    const now = document.activeElement;
    if (now && now !== from && now !== document.body && from?.isConnected) return;
    const element = find();
    if (!element) return;
    then?.(element);
    element.focus();
  });
  run(frames);
}
/** Where Undo and Redo keys undo typing rather than local changes (not checkboxes, radio buttons and the like). */
const textFieldSelector = "input:not([type=checkbox], [type=radio], [type=button], [type=submit], [type=reset], [type=range], [type=color], [type=file]), textarea, [contenteditable]:not([contenteditable='false'])";
function chordFor(event: KeyboardEvent | React.KeyboardEvent): string | null {
  if (["Meta", "Control", "Alt", "Shift"].includes(event.key)) return null;
  const modifiers = [event.metaKey && "Meta", event.ctrlKey && "Ctrl", event.altKey && "Alt", event.shiftKey && "Shift"].filter(Boolean);
  // Option/Alt can turn letters into symbols (for example Option+R becomes ® on macOS).
  const key = /^Key[A-Z]$/.test(event.code) ? event.code.slice(3)
    : /^Digit[0-9]$/.test(event.code) ? event.code.slice(5)
    : event.code === "Comma" ? ","
    : event.key.length === 1 ? event.key.toUpperCase() : event.key;
  return [...modifiers, key].join("+");
}
function normalizeShortcut(input: string): string | null {
  const parts = input.trim().split(/\s*\+\s*/);
  if (parts.length < 2 || parts.some(part => !part)) return null;
  const aliases: Record<string, string> = {
    cmd: "Meta", command: "Meta", meta: "Meta", "⌘": "Meta",
    ctrl: "Ctrl", control: "Ctrl", option: "Alt", opt: "Alt", alt: "Alt", "⌥": "Alt",
    shift: "Shift", "⇧": "Shift"
  };
  const modifiers = parts.slice(0, -1).map(part => aliases[part.toLowerCase()]);
  if (modifiers.some(part => !part) || new Set(modifiers).size !== modifiers.length || !modifiers.some(part => part !== "Shift")) return null;
  const rawKey = parts.at(-1)!;
  const namedKeys: Record<string, string> = { enter: "Enter", tab: "Tab", space: " ", escape: "Escape", backspace: "Backspace", delete: "Delete", arrowup: "ArrowUp", arrowdown: "ArrowDown", arrowleft: "ArrowLeft", arrowright: "ArrowRight" };
  const key = rawKey.length === 1 ? rawKey.toUpperCase() : namedKeys[rawKey.toLowerCase()] || (/^f(?:[1-9]|1[0-2])$/i.test(rawKey) ? rawKey.toUpperCase() : null);
  if (!key) return null;
  return [...["Meta", "Ctrl", "Alt", "Shift"].filter(part => modifiers.includes(part)), key].join("+");
}
type SearchEnvelope = { id: number; result: SearchResult };
const emptySearchResult: SearchResult = { items: [], matchedFolderIds: [], error: null };

function useSearch(items: Item[], options: SearchOptions): { result: SearchResult; searching: boolean } {
  const [result, setResult] = useState<SearchResult>(emptySearchResult);
  const [searching, setSearching] = useState(false);
  const requested = useRef<{ items: Item[]; options: SearchOptions } | null>(null);
  const worker = useRef<Worker | null>(null);
  const serial = useRef(0);
  const timer = useRef<number | null>(null);
  const debounce = useRef<number | null>(null);
  const running = useRef(false);
  const createWorker = useCallback(() => {
    const instance = new Worker(new URL("./search.worker.ts", import.meta.url), { type: "module" });
    instance.onmessage = (event: MessageEvent<SearchEnvelope>) => {
      if (instance !== worker.current || event.data.id !== serial.current) return;
      running.current = false;
      if (timer.current) window.clearTimeout(timer.current);
      setResult(event.data.result);
      setSearching(false);
    };
    instance.onerror = () => {
      if (instance !== worker.current) return;
      running.current = false;
      if (timer.current) window.clearTimeout(timer.current);
      setResult({ items: [], matchedFolderIds: [], error: "Search could not complete." });
      setSearching(false);
    };
    instance.postMessage({ type: "data", items });
    return instance;
  }, [items]);
  useEffect(() => {
    worker.current?.terminate();
    running.current = false;
    worker.current = createWorker();
    return () => {
      if (timer.current) window.clearTimeout(timer.current);
      if (debounce.current) window.clearTimeout(debounce.current);
      worker.current?.terminate();
      worker.current = null;
    };
  }, [createWorker]);
  useEffect(() => {
    const id = ++serial.current;
    requested.current = { items, options };
    if (debounce.current) window.clearTimeout(debounce.current);
    if (running.current) {
      worker.current?.terminate();
      worker.current = createWorker();
      running.current = false;
    }
    if (timer.current) window.clearTimeout(timer.current);
    setResult(emptySearchResult);
    setSearching(true);
    debounce.current = window.setTimeout(() => {
      running.current = true;
      worker.current?.postMessage({ type: "search", id, options });
      if (options.regex && options.query.trim()) timer.current = window.setTimeout(() => {
        if (id !== serial.current) return;
        worker.current?.terminate();
        worker.current = createWorker();
        running.current = false;
        setResult({ items: [], matchedFolderIds: [], error: "Regex search took too long. Try a narrower expression." });
        setSearching(false);
      }, 350);
    }, 120);
    return () => {
      if (debounce.current) window.clearTimeout(debounce.current);
      if (timer.current) window.clearTimeout(timer.current);
    };
  }, [createWorker, items, options]);
  return requested.current?.items === items && requested.current.options === options
    ? { result, searching }
    : { result: emptySearchResult, searching: true };
}

function Highlight({ value, queries, spans }: { value: string; queries: string[]; spans?: MatchSpan[] }) {
  if (spans?.length) {
    const parts: React.ReactNode[] = [];
    let cursor = 0;
    for (const [start, end] of [...spans].sort((a, b) => a[0] - b[0] || b[1] - a[1])) {
      if (end <= cursor || start >= value.length) continue;
      if (start > cursor) parts.push(<Highlight key={`text-${cursor}`} value={value.slice(cursor, start)} queries={queries} />);
      const from = Math.max(start, cursor);
      parts.push(<mark key={`mark-${from}`}>{value.slice(from, end)}</mark>);
      cursor = end;
    }
    if (cursor < value.length) parts.push(<Highlight key={`text-${cursor}`} value={value.slice(cursor)} queries={queries} />);
    return <>{parts}</>;
  }
  let terms: { value: string; quoted?: boolean }[] = [];
  for (const query of queries) {
    try { terms.push(...parseQuery(query).flat()); } catch { /* error is shown in search */ }
  }
  terms = terms.filter(term => term.value).sort((a, b) => b.value.length - a.value.length);
  if (!terms.length) return <>{value}</>;
  const pattern = new RegExp("(" + terms.map(term => term.value.replace(/[.*+?^$()|[\]{}\\]/g, "\\$&")).join("|") + ")", "ig");
  return <>{value.split(pattern).flatMap((part, index) => {
    if (terms.some(term => term.value.toLowerCase() === part.toLowerCase())) return [<mark key={index}>{part}</mark>];
    return part.split(/([\p{L}\p{N}]+)/gu).map((word, wordIndex) =>
      terms.some(term => !term.quoted && fuzzyWordMatch(word, term.value)) ? <mark key={`${index}-${wordIndex}`}>{word}</mark> : word
    );
  })}</>;
}

/** Short source label; a Safari profile named "Safari" is shown once rather than as "Safari · Safari". */
function sourceLabel(browserId: string, profileName: string) {
  if (browserId === localSource.browserId) return profileName;
  const browser = browserShortNames[browserId as BrowserId] || browserId;
  return profileName === browser ? browser : `${browser} · ${profileName}`;
}

/** Full source name, such as "Google Chrome · Work"; local folders are simply "Local folders". */
function sourceTitle(browserId: string, profileName: string) {
  return browserId === localSource.browserId ? "Local folders" : `${(browserNames as Record<string, string>)[browserId] || browserId} · ${profileName}`;
}

export default function App({ localApi = defaultLocalApi, onHistoryMenu = defaultOnHistoryMenu }: { localApi?: LocalApi; onHistoryMenu?: HistoryMenuListener } = {}) {
  const [profiles, setProfiles] = useState<BrowserProfile[]>([]);
  const [discoveryErrors, setDiscoveryErrors] = useState<Partial<Record<BrowserId, string>>>({});
  const [fullDiskAccessError, setFullDiskAccessError] = useState<string | null>(null);
  const [recoveryNotice, setRecoveryNotice] = useState<string | null>(null);
  const [prefs, setPrefs] = useState<Preferences>(defaultPrefs);
  const [data, setData] = useState<Record<string, ProfileData>>({});
  const [options, setOptions] = useState<SearchOptions>(defaultOptions);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // Every selected result; selectedId is the current row (focus and details panel) within or beside it.
  const [selection, setSelection] = useState<Selection>(emptySelection);
  // Where a Shift range in the sidebar starts and ends; the selected folders themselves are options.scopeIds.
  const [navEnds, setNavEnds] = useState<{ anchor: string | null; focus: string | null }>({ anchor: null, focus: null });
  const [collapsedNav, setCollapsedNav] = useState<Set<string>>(new Set());
  const [collapsedResults, setCollapsedResults] = useState<Set<string>>(new Set());
  // Profile groups whose folders are hidden in the sidebar; kept for this session only.
  const [foldedProfiles, setFoldedProfiles] = useState<Set<string>>(new Set());
  const [foldersOpen, setFoldersOpen] = useState(true);
  const [leftSidebarOpen, setLeftSidebarOpen] = useState(true);
  const [rightSidebarOpen, setRightSidebarOpen] = useState(true);
  const [showBookmarkCounts, setShowBookmarkCounts] = useState(() => {
    try { return window.localStorage.getItem("bookmarktivity-show-bookmark-counts") !== "false"; }
    catch { return true; }
  });
  const [showStaleWarnings, setShowStaleWarnings] = useState(() => {
    try { return window.localStorage.getItem("bookmarktivity-show-stale-warnings") === "true"; }
    catch { return false; }
  });
  const [leftSidebarWidth, setLeftSidebarWidth] = useState(() => storedSidebarWidth("left"));
  const [rightSidebarWidth, setRightSidebarWidth] = useState(() => storedSidebarWidth("right"));
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<"profiles" | "shortcuts">("profiles");
  const [syntaxOpen, setSyntaxOpen] = useState(false);
  const [refreshOpen, setRefreshOpen] = useState(false);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [profileMenu, setProfileMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  // Dragging a profile to reorder it: in the sidebar (list "nav") or within one browser in Settings (list = browser id).
  const dragging = useRef<{ list: string; id: string } | null>(null);
  const [dropTarget, setDropTarget] = useState<{ list: string; id: string; side: "before" | "after" } | null>(null);
  const [localDialog, setLocalDialog] = useState<LocalDialogState | null>(null);
  const [revealedId, setRevealedId] = useState<string | null>(null);
  const [confirmState, setConfirmState] = useState<(ConfirmState & { returnFocus: () => void }) | null>(null);
  const dialogReturn = useRef<{ surface: MenuSurface; id: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("Choose a browser profile in Settings to begin.");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [directoryDrafts, setDirectoryDrafts] = useState<Record<BrowserId, string>>({ edge: "", chrome: "", brave: "", firefox: "", safari: "" });
  const [capturingShortcut, setCapturingShortcut] = useState<ShortcutAction | null>(null);
  const [shortcutDraft, setShortcutDraft] = useState("");
  const shortcutCaptureRef = useRef<HTMLButtonElement>(null);
  const queryRef = useRef<HTMLInputElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const resizing = useRef<{ side: SidebarSide; startX: number; startWidth: number } | null>(null);
  const refineRef = useRef<HTMLInputElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);
  const navInitialized = useRef(false);
  const [resultScroll, setResultScroll] = useState(0);
  const [resultHeight, setResultHeight] = useState(560);
  const escapeAt = useRef(0);
  const loaded = useRef(false);
  // Each read of a profile takes a new generation; a result is applied only if no later
  // read started (or the profile was dropped) meanwhile, so results cannot land out of order.
  const readGenerations = useRef<Record<string, number>>({});
  const activeReads = useRef(0);

  const { message: toast, action: toastAction, notify } = useToast();
  const noHistory: LocalHistory = { undo: null, redo: null };
  const [, setHistory] = useState<LocalHistory>(noHistory);
  // Toast buttons run the latest undo and redo, whichever render made them.
  const runHistoryRef = useRef<(direction: "undo" | "redo") => Promise<void>>(async () => {});
  const undoAction: ToastAction = { label: "Undo", run: () => void runHistoryRef.current("undo") };
  const redoAction: ToastAction = { label: "Redo", run: () => void runHistoryRef.current("redo") };

  useEffect(() => {
    try { window.localStorage.setItem("bookmarktivity-left-sidebar-width", String(leftSidebarWidth)); } catch { /* layout still works without storage */ }
  }, [leftSidebarWidth]);
  useEffect(() => {
    try { window.localStorage.setItem("bookmarktivity-right-sidebar-width", String(rightSidebarWidth)); } catch { /* layout still works without storage */ }
  }, [rightSidebarWidth]);
  useEffect(() => {
    try { window.localStorage.setItem("bookmarktivity-show-bookmark-counts", String(showBookmarkCounts)); } catch { /* the toggle still works without storage */ }
  }, [showBookmarkCounts]);
  useEffect(() => {
    try { window.localStorage.setItem("bookmarktivity-show-stale-warnings", String(showStaleWarnings)); } catch { /* the toggle still works without storage */ }
  }, [showStaleWarnings]);
  useEffect(() => {
    document.documentElement.dataset.theme = prefs.theme === "dark" ? "dark" : "light";
  }, [prefs.theme]);

  const resizeSidebar = (side: SidebarSide, width: number) => {
    const { min, max } = sidebarLimits[side];
    const available = side === "left"
      ? (frameRef.current?.clientWidth || window.innerWidth) - (rightSidebarOpen ? rightSidebarWidth : 0) - 320
      : (contentRef.current?.clientWidth || window.innerWidth) - 320;
    const next = Math.max(min, Math.min(max, Math.max(min, available), width));
    (side === "left" ? setLeftSidebarWidth : setRightSidebarWidth)(next);
  };
  const startSidebarResize = (side: SidebarSide, event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    resizing.current = { side, startX: event.clientX, startWidth: side === "left" ? leftSidebarWidth : rightSidebarWidth };
  };
  const moveSidebarResize = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = resizing.current;
    if (!drag) return;
    resizeSidebar(drag.side, drag.startWidth + (event.clientX - drag.startX) * (drag.side === "left" ? 1 : -1));
  };
  const stopSidebarResize = () => { resizing.current = null; };
  const sidebarResizeKey = (side: SidebarSide, event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const direction = event.key === "ArrowRight" ? 1 : -1;
    resizeSidebar(side, (side === "left" ? leftSidebarWidth : rightSidebarWidth) + direction * (side === "left" ? 20 : -20));
  };

  const profileMap = useMemo(() => new Map(profiles.map(profile => [profile.id, profile])), [profiles]);
  // Every profile id (Local included) in the user's order; within a browser this sets the profiles' order.
  const order = useMemo(() => fullOrder(prefs.profileOrder ?? [], LOCAL_ID, profiles.map(profile => profile.id)), [prefs.profileOrder, profiles]);
  // Blocks are Local and each browser; a browser's profiles always sit together, in the sidebar and in Settings.
  const blockOf = useCallback((id: string): string | null => id === LOCAL_ID ? LOCAL_ID : profileMap.get(id)?.browserId ?? null, [profileMap]);
  const blocks = useMemo(() => blockOrder(prefs.browserOrder ?? [], order, blockOf, [LOCAL_ID, ...browserIds]), [prefs.browserOrder, order, blockOf]);
  // The full order as shown: block after block. The sidebar shows Local and the enabled profiles of it.
  const arranged = useMemo(() => arrange(blocks, order, blockOf), [blocks, order, blockOf]);
  // Enabled profiles in discovery order: search reads these, so a reorder never re-runs the search.
  const enabledFound = useMemo(() => profiles.filter(p => prefs.enabledProfileIds.includes(p.id)), [profiles, prefs.enabledProfileIds]);
  // The same profiles in the user's order, for the sidebar and menus.
  const enabled = useMemo(() => {
    const rank = new Map(arranged.map((id, index) => [id, index]));
    return [...enabledFound].sort((a, b) => rank.get(a.id)! - rank.get(b.id)!);
  }, [enabledFound, arranged]);
  const bindings = useMemo(() => ({ ...defaultBindings, ...prefs.shortcuts }) as Record<ShortcutAction, string>, [prefs.shortcuts]);
  const allItems = useMemo(() => [LOCAL_ID, ...enabledFound.map(profile => profile.id)].flatMap(id => {
    const profileData = data[id];
    return profileData ? [...profileData.folders, ...profileData.bookmarks] : [];
  }), [enabledFound, data]);
  const folderMap = useMemo(() => new Map(allItems.filter((item): item is Folder => item.kind === "folder").map(item => [item.id, item])), [allItems]);
  const bookmarkCounts = useMemo(() => bookmarkCountsByFolder(allItems), [allItems]);
  const folderChildren = useMemo(() => {
    const children = new Map<string, Folder[]>();
    for (const item of allItems) {
      if (item.kind !== "folder") continue;
      const parent = item.parentId || "";
      if (!children.has(parent)) children.set(parent, []);
      children.get(parent)!.push(item);
    }
    return children;
  }, [allItems]);
  const snapshotWarnings = useMemo(() => enabled.filter(profile => Boolean(data[profile.id]?.warning)), [enabled, data]);
  // The sidebar's profile groups in the user's order: Local and the enabled browser profiles.
  const profileGroups = useMemo(() => visibleOrder(arranged, new Set([LOCAL_ID, ...enabled.map(profile => profile.id)])).map(id => {
    const profile = profileMap.get(id);
    return { id, label: profile ? sourceLabel(profile.browserId, profile.name) : localSource.profileName };
  }), [arranged, enabled, profileMap]);
  const scopedProfile = options.scopeProfileId ? profileGroups.find(group => group.id === options.scopeProfileId) || null : null;
  // A scoped profile that is no longer listed (not found again, say) must not hide results while the sidebar shows everything.
  const searchOptions = useMemo(() => options.scopeProfileId && !scopedProfile ? { ...options, scopeProfileId: null } : options, [options, scopedProfile]);
  const { result, searching } = useSearch(allItems, searchOptions);
  useLayoutEffect(() => {
    setCollapsedResults(new Set(result.items.filter(item => item.kind === "folder").map(item => item.id)));
  }, [result.items]);
  const tree = useMemo(() => arrangeTree(result.items, collapsedResults), [result.items, collapsedResults]);
  const visible = tree.visible;
  // Every result in tree order, whether or not its folder is open: ticks inside a closed folder still count.
  const listed = useMemo(() => arrangeTree(result.items, new Set()).visible, [result.items]);
  const listedIds = useMemo(() => listed.map(item => item.id), [listed]);
  const virtual = visible.length > 250;
  const rowHeight = 44;
  const listHeadHeight = 28;
  const firstVisible = virtual ? Math.max(0, Math.floor(Math.max(0, resultScroll - listHeadHeight) / rowHeight) - 4) : 0;
  const lastVisible = virtual ? Math.min(visible.length, firstVisible + Math.ceil(resultHeight / rowHeight) + 10) : visible.length;
  const rendered = visible.slice(firstVisible, lastVisible);
  const visibleIds = useMemo(() => visible.map(item => item.id), [visible]);
  const selected = visible.find(item => item.id === selectedId) || visible.find(item => selection.ids.has(item.id)) || visible[0] || null;
  const selectionCount = selection.ids.size;
  // The header box: every listed row selected, some of them, or none.
  const selectedListed = useMemo(() => visibleIds.reduce((count, id) => count + (selection.ids.has(id) ? 1 : 0), 0), [visibleIds, selection]);
  const allListedSelected = visibleIds.length > 0 && selectedListed === visibleIds.length;
  const selectAllRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (selectAllRef.current) selectAllRef.current.indeterminate = selectedListed > 0 && !allListedSelected;
  });
  const selectedPath = selected ? folderPath(selected.kind === "folder" ? selected.id : selected.parentId, folderMap) : [];
  const scopedFolders = options.scopeIds.map(id => folderMap.get(id)).filter((folder): folder is Folder => Boolean(folder));
  const scopedFolder = scopedFolders.length === 1 ? scopedFolders[0] : null;
  const scopeNames = scopedFolders.length > 3 ? `${scopedFolders.length} folders` : scopedFolders.map(folder => folder.name).join(", ");
  const scopeLabel = scopedProfile ? scopedProfile.label : scopedFolder ? scopedFolder.name : scopedFolders.length ? `${scopedFolders.length} folders` : null;
  // Every item by parent, for actions on sidebar folders, which stand for everything inside them.
  const allTree = useMemo(() => arrangeTree(allItems, new Set()), [allItems]);
  const allChildren = allTree.children;
  const hasDates = allItems.some(item => item.dateAdded != null);
  const hasModified = allItems.some(item => item.dateModified != null);
  const totalBookmarks = useMemo(() => allItems.reduce((total, item) => total + (item.kind === "bookmark" ? 1 : 0), 0), [allItems]);

  const readTargets = useCallback(async (targets: BrowserProfile[], label: string) => {
    if (!targets.length) { if (label !== allSourcesLabel) setStatus("No enabled profiles to re-read."); return; }
    const generations = targets.map(profile => {
      const generation = (readGenerations.current[profile.id] || 0) + 1;
      readGenerations.current[profile.id] = generation;
      return generation;
    });
    activeReads.current += 1;
    setBusy(true);
    try {
      const outcomes = await Promise.allSettled(targets.map(profile => native.readProfile(profile.id)));
      const updates: Record<string, ProfileData> = {};
      const failures: Record<string, string> = {};
      const current = targets.filter((profile, index) => readGenerations.current[profile.id] === generations[index]);
      outcomes.forEach((outcome, index) => {
        const profile = targets[index];
        if (readGenerations.current[profile.id] !== generations[index]) return;
        if (outcome.status === "fulfilled") updates[profile.id] = outcome.value;
        else failures[profile.id] = profileDiscoveryError(outcome.reason);
      });
      if (!current.length) return;
      setData(previous => {
        const next = { ...previous, ...updates };
        current.forEach(profile => { if (failures[profile.id]) delete next[profile.id]; });
        return next;
      });
      setErrors(previous => {
        const next = { ...previous };
        current.forEach(profile => delete next[profile.id]);
        return { ...next, ...failures };
      });
      const successCount = Object.keys(updates).length;
      const failedCount = Object.keys(failures).length;
      setStatus(`${label}: ${successCount} refreshed${failedCount ? `, ${failedCount} failed. Data for failed profiles was removed.` : "."}`);
    } finally {
      activeReads.current -= 1;
      if (!activeReads.current) setBusy(false);
    }
  }, []);

  /** Shows the local data after a change, undo or redo, with the undo history when it is known. */
  const applyLocal = useCallback((localData: ProfileData, next?: LocalHistory) => {
    if (next) setHistory(next);
    setData(previous => ({ ...previous, [LOCAL_ID]: localData }));
    setErrors(previous => { if (!(LOCAL_ID in previous)) return previous; const next = { ...previous }; delete next[LOCAL_ID]; return next; });
    // A scope inside a deleted local folder would leave the results empty with no way to tell why.
    setOptions(previous => {
      const kept = previous.scopeIds.filter(id => !id.startsWith(`["${LOCAL_ID}",`) || localData.folders.some(folder => folder.id === id));
      return kept.length === previous.scopeIds.length ? previous : { ...previous, scopeIds: kept };
    });
  }, []);
  // Local folders never block browser sources: a failure is shown like a profile read failure,
  // and the database is left untouched for the user to recover.
  const loadLocal = useCallback(async () => {
    try { applyLocal(await localApi.read()); }
    catch (error) {
      setData(previous => { const next = { ...previous }; delete next[LOCAL_ID]; return next; });
      setErrors(previous => ({ ...previous, [LOCAL_ID]: String(error) }));
    }
  }, [applyLocal, localApi]);

  // Drops profiles from the workspace and discards any read of them still running.
  const forgetProfiles = useCallback((ids: string[]) => {
    if (!ids.length) return;
    ids.forEach(id => { readGenerations.current[id] = (readGenerations.current[id] || 0) + 1; });
    setData(previous => { const copy = { ...previous }; ids.forEach(id => delete copy[id]); return copy; });
    setErrors(previous => { const copy = { ...previous }; ids.forEach(id => delete copy[id]); return copy; });
  }, []);

  useEffect(() => {
    if (loaded.current) return;
    loaded.current = true;
    if (!inTauri) {
      setProfiles(sampleProfiles);
      let previewTheme: "light" | "dark" = "light";
      try { if (window.localStorage.getItem("bookmarktivity-theme") === "dark") previewTheme = "dark"; } catch { /* use light theme */ }
      setPrefs({ ...defaultPrefs, enabledProfileIds: ["sample-personal", "sample-work"], theme: previewTheme });
      const benchmark = import.meta.env.DEV && new URLSearchParams(location.search).has("benchmark");
      setData(benchmark ? benchmarkSample() : sampleData);
      void loadLocal();
      setStatus(benchmark
        ? "Synthetic performance collection · 8,000 items."
        : "Browser preview with synthetic bookmarks. Open the Tauri desktop app to connect browser profiles.");
      return;
    }
    void (async () => {
      try {
        const saved = await native.loadPreferences();
        setDirectoryDrafts({ edge: saved.edgeUserDataDir || "", chrome: saved.chromeUserDataDir || "", brave: saved.braveUserDataDir || "", firefox: saved.firefoxUserDataDir || "", safari: saved.safariUserDataDir || "" });
        const outcomes = await Promise.allSettled(browserIds.map(browserId => native.discoverProfiles(browserId, directoryFor(saved, browserId))));
        setDiscoveryErrors(Object.fromEntries(outcomes.flatMap((outcome, index) => outcome.status === "rejected" ? [[browserIds[index], profileDiscoveryError(outcome.reason)]] : [])));
        const discovered = outcomes.flatMap(outcome => outcome.status === "fulfilled" ? outcome.value : []);
        const migrated = [...new Set(saved.enabledProfileIds.map(id => {
          const legacy = discovered.find(profile => profile.browserId === "edge" && profile.folderId === id);
          return legacy?.id || id;
        }))];
        const { recoveryNotice, ...savedPrefs } = saved;
        // Settings usually opens straight away after a recovery and covers the status line, so it shows the notice too.
        if (recoveryNotice) setRecoveryNotice(recoveryNotice);
        const nextPrefs = { ...defaultPrefs, ...savedPrefs, enabledProfileIds: migrated };
        if (migrated.some((id, index) => id !== saved.enabledProfileIds[index])) await native.savePreferences(nextPrefs);
        setPrefs(nextPrefs);
        setProfiles(discovered);
        await readTargets(discovered.filter(p => migrated.includes(p.id)), "Startup");
        await loadLocal();
        const failures = outcomes.flatMap((outcome, index) => outcome.status === "rejected" ? [{ browser: browserNames[browserIds[index]], message: String(outcome.reason) }] : []);
        const lines = recoveryNotice ? [recoveryNotice] : [];
        if (failures.length) {
          lines.push(...failures.map(({ browser, message }) => `${browser}: ${message}`));
          if (failures.some(({ message }) => needsFullDiskAccess(message))) lines.push(fullDiskAccessHint);
        }
        if (lines.length) setStatus(lines.join("\n"));
        if (!discovered.some(profile => migrated.includes(profile.id))) setSettingsOpen(true);
      } catch (error) {
        setStatus(profileDiscoveryError(error));
        setSettingsOpen(true);
      }
    })();
  }, [readTargets, loadLocal]);

  useEffect(() => {
    // Keep selected rows that are still listed after the results change; drop the rest.
    // Results are empty while a search runs, so wait for the new ones before pruning.
    if (searching) return;
    const pruned = pruneSelection(selection, listedIds);
    if (pruned !== selection) setSelection(pruned);
  }, [listedIds, selection, searching]);

  useEffect(() => {
    if (selected && selected.id !== selectedId) {
      setSelectedId(selected.id);
      if (!selection.ids.size) setSelection(selectOnly(selected.id));
    }
    if (!selected && selectedId && !searching) setSelectedId(null);
  }, [selected, selectedId, selection, searching]);

  useEffect(() => {
    if (inTauri && !navInitialized.current && allItems.length) {
      navInitialized.current = true;
      setCollapsedNav(new Set(allItems.filter(item => item.kind === "folder").map(item => item.id)));
    }
  }, [allItems]);

  useEffect(() => {
    const element = resultsRef.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setResultHeight(element.clientHeight));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (resultsRef.current) resultsRef.current.scrollTop = 0;
    setResultScroll(0);
  }, [options.query, options.refine, options.scopeIds, options.scopeProfileId, options.scopeMode, options.sort, options.fields, options.regex, allItems]);

  const updateOptions = (patch: Partial<SearchOptions>) => {
    setOptions(previous => ({ ...previous, ...patch }));
  };

  const dropProfileFromScope = (profileId: string) => setOptions(previous => {
    const kept = previous.scopeIds.filter(id => folderMap.get(id)?.source.profileId !== profileId);
    const profileKept = previous.scopeProfileId === profileId ? null : previous.scopeProfileId;
    return kept.length === previous.scopeIds.length && profileKept === previous.scopeProfileId ? previous : { ...previous, scopeIds: kept, scopeProfileId: profileKept };
  });
  /** A whole profile as the scope, or everything when null; it replaces any selected folders. */
  const chooseProfile = (profileId: string | null) => {
    setNavEnds({ anchor: null, focus: null });
    updateOptions({ scopeIds: [], scopeProfileId: profileId });
  };
  const refresh = async (targets: BrowserProfile[], label: string) => {
    setRefreshOpen(false);
    if (activeReads.current) return;
    // Count the key retry as part of the read so a second click cannot slip in before it.
    activeReads.current += 1;
    setBusy(true);
    try {
      // An explicit re-read is the user's "try again": ask once more for declined keys.
      try { await native.retryKeyAccess(); } catch { /* read with the remembered outcome */ }
      await readTargets(targets, label);
      if (label === allSourcesLabel) await loadLocal();
    } finally {
      activeReads.current -= 1;
      if (!activeReads.current) setBusy(false);
    }
  };

  /** Saves a new order (both parts are always written); a failed save leaves the order as it was. */
  const saveOrder = async (next: { profileOrder?: string[]; browserOrder?: string[] }) => {
    const nextPrefs: Preferences = { ...prefs, profileOrder: next.profileOrder ?? order, browserOrder: next.browserOrder ?? blocks };
    if (!inTauri) { setPrefs(nextPrefs); return; }
    try { await native.savePreferences(nextPrefs); setPrefs(nextPrefs); }
    catch (error) { notify(String(error)); }
  };
  /** The blocks that have a group in the sidebar, in order. */
  const shownBlocks = () => [...new Set(profileGroups.map(group => blockOf(group.id)!))];
  /** Moves a block into the place of `targetBlock` among `among`; blocks not in `among` keep their relative place. */
  const moveBlock = (block: string, targetBlock: string, among: string[]) => {
    const next = moveAmong(blocks, among, block, targetBlock);
    if (next !== blocks) void saveOrder({ browserOrder: next });
  };
  /** A sidebar drop or menu move onto `targetId`: within one browser it moves the profile, otherwise the whole block. */
  const moveGroup = (id: string, targetId: string) => {
    const block = blockOf(id), targetBlock = blockOf(targetId);
    if (!block || !targetBlock) return;
    if (block !== targetBlock) { moveBlock(block, targetBlock, shownBlocks()); return; }
    const next = moveAmong(order, profileGroups.map(group => group.id).filter(group => blockOf(group) === block), id, targetId);
    if (next !== order) void saveOrder({ profileOrder: next });
  };
  // The cached sidebar groups call the latest move, so a drop never saves older preferences.
  const moveGroupRef = useRef(moveGroup);
  moveGroupRef.current = moveGroup;
  /** Where the drop line goes in the sidebar: a move to another browser moves the whole block, so the line marks the block's edge. */
  const groupDropIndicator = (sourceId: string, targetId: string): { id: string; side: "before" | "after" } => {
    const ids = profileGroups.map(group => group.id);
    const block = blockOf(sourceId), targetBlock = blockOf(targetId);
    if (block === targetBlock) return { id: targetId, side: ids.indexOf(sourceId) < ids.indexOf(targetId) ? "after" : "before" };
    const shown = shownBlocks(), inTarget = ids.filter(id => blockOf(id) === targetBlock);
    return shown.indexOf(block!) < shown.indexOf(targetBlock!) ? { id: inTarget[inTarget.length - 1], side: "after" } : { id: inTarget[0], side: "before" };
  };
  const groupDropIndicatorRef = useRef(groupDropIndicator);
  groupDropIndicatorRef.current = groupDropIndicator;
  /** Drag handlers for one entry of a reorderable list; `seq` is the list in view, `move` applies a drop. */
  const reorderDrag = (list: string, id: string, seq: string[], move: (id: string, targetId: string) => void,
    indicate?: (sourceId: string, targetId: string) => { id: string; side: "before" | "after" }) => ({
    onDragStart: (event: React.DragEvent<HTMLElement>) => {
      // A profile row sits inside its browser's section: the innermost list owns the drag.
      event.stopPropagation();
      dragging.current = { list, id };
      event.dataTransfer?.setData("text/plain", id);
      if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
    },
    onDragOver: (event: React.DragEvent<HTMLElement>) => {
      const source = dragging.current;
      if (!source || source.list !== list || source.id === id) return;
      event.preventDefault();
      const shown = indicate?.(source.id, id) ?? { id, side: seq.indexOf(source.id) < seq.indexOf(id) ? "after" as const : "before" as const };
      setDropTarget(previous => previous?.list === list && previous.id === shown.id && previous.side === shown.side ? previous : { list, ...shown });
    },
    onDragLeave: () => setDropTarget(previous => previous?.list === list && previous.id === id ? null : previous),
    onDrop: (event: React.DragEvent<HTMLElement>) => {
      const source = dragging.current;
      if (!source || source.list !== list) return;
      event.preventDefault();
      dragging.current = null;
      setDropTarget(null);
      move(source.id, id);
    },
    onDragEnd: () => { dragging.current = null; setDropTarget(null); }
  });
  const dropClass = (list: string, id: string) => dropTarget?.list === list && dropTarget.id === id ? ` drop-${dropTarget.side}` : "";
  const openProfileMenuAt = (id: string, x: number, y: number) => {
    setContextMenu(null);
    const width = 250, height = 6 * 32 + 40;
    setProfileMenu({ id, x: Math.max(8, Math.min(x, window.innerWidth - width - 8)), y: Math.max(8, Math.min(y, window.innerHeight - height - 8)) });
  };
  const openProfileMenu = (id: string, event: React.MouseEvent<HTMLElement>) => {
    event.preventDefault();
    openProfileMenuAt(id, event.clientX, event.clientY);
  };
  /** Closes the profile group menu, putting focus back on the group's header when asked. */
  const closeProfileMenu = (restoreFocus: boolean) => {
    if (!profileMenu) return;
    setProfileMenu(null);
    if (restoreFocus) focusLater(() => document.querySelector<HTMLElement>(`[data-profile-id="${CSS.escape(profileMenu.id)}"]`));
  };

  const toggleProfile = async (id: string, checked: boolean) => {
    const next: Preferences = {
      ...prefs,
      enabledProfileIds: checked ? [...new Set([...prefs.enabledProfileIds, id])] : prefs.enabledProfileIds.filter(value => value !== id)
    };
    if (!inTauri) {
      setPrefs(next);
      if (!checked) dropProfileFromScope(id);
      return;
    }
    try {
      await native.savePreferences(next);
      setPrefs(next);
      if (checked) {
        const profile = profiles.find(p => p.id === id);
        if (profile) await readTargets([profile], profile.name);
      } else {
        forgetProfiles([id]);
        dropProfileFromScope(id);
        setStatus("Profile removed from this workspace.");
      }
    } catch (error) { notify(String(error)); }
  };

  const findProfiles = async (browserId: BrowserId, chosenDirectory?: string) => {
    const directory = (chosenDirectory ?? directoryDrafts[browserId]).trim() || null;
    try {
      const found = await native.discoverProfiles(browserId, directory);
      setDiscoveryErrors(previous => { const next = { ...previous }; delete next[browserId]; return next; });
      const oldIds = profiles.filter(profile => profile.browserId === browserId).map(profile => profile.id);
      const foundIds = new Set(found.map(profile => profile.id));
      const next: Preferences = {
        ...prefs,
        enabledProfileIds: prefs.enabledProfileIds.filter(id => !oldIds.includes(id) || foundIds.has(id)),
        // Keep the order on screen: finding profiles again must not move them. Newly found profiles go last.
        profileOrder: fullOrder(order, LOCAL_ID, found.map(profile => profile.id)),
        browserOrder: blocks,
        [`${browserId}UserDataDir`]: directory
      };
      await native.savePreferences(next);
      setPrefs(next);
      setProfiles(previous => [...previous.filter(profile => profile.browserId !== browserId), ...found]);
      if (oldIds.some(id => !foundIds.has(id))) {
        forgetProfiles(oldIds.filter(id => !foundIds.has(id)));
        updateOptions({ scopeIds: [] });
      }
      const enabledFound = found.filter(profile => next.enabledProfileIds.includes(profile.id));
      if (enabledFound.length) await readTargets(enabledFound, browserNames[browserId]);
      else setStatus(`Found ${found.length} ${browserNames[browserId]} ${found.length === 1 ? "profile" : "profiles"}. Choose which to include.`);
    } catch (error) {
      const message = profileDiscoveryError(error);
      setDiscoveryErrors(previous => ({ ...previous, [browserId]: message }));
      setStatus(message);
    }
  };

  const chooseProfileDirectory = async (browserId: BrowserId) => {
    try {
      const directory = await native.chooseUserDataDir(browserId);
      if (!directory) return;
      setDirectoryDrafts(previous => ({ ...previous, [browserId]: directory }));
      await findProfiles(browserId, directory);
    } catch (error) { setStatus(profileDiscoveryError(error)); }
  };

  const openFullDiskAccessSettings = async () => {
    try {
      await native.openFullDiskAccessSettings();
      setFullDiskAccessError(null);
    } catch (error) { setFullDiskAccessError(String(error)); }
  };

  const saveShortcuts = async (shortcuts: Record<string, string>): Promise<boolean> => {
    const next = { ...prefs, shortcuts };
    try {
      if (inTauri) await native.savePreferences(next);
      setPrefs(next);
      return true;
    } catch (error) { notify(String(error)); return false; }
  };
  const saveTheme = async (theme: "light" | "dark") => {
    const next = { ...prefs, theme };
    try {
      if (inTauri) await native.savePreferences(next);
      else window.localStorage.setItem("bookmarktivity-theme", theme);
      setPrefs(next);
    } catch (error) { notify(String(error)); }
  };
  const applyShortcut = async (action: ShortcutAction, input: string) => {
    const chord = normalizeShortcut(input);
    if (!chord) { notify("Enter a shortcut such as Cmd+G or Ctrl+G."); return; }
    if (profileDigitOf(chord)) { notify("That shortcut goes to a profile in the sidebar. Choose another."); return; }
    // Ctrl+Y always redoes on Windows and Linux, as in other apps there.
    if (!mac && chord === "Ctrl+Y" && action !== "redo") { notify(`That shortcut is used for ${shortcutNames.redo}.`); return; }
    const conflict = (Object.keys(bindings) as ShortcutAction[]).find(key => key !== action && bindings[key] === chord);
    if (conflict) { notify(`That shortcut is already used for ${shortcutNames[conflict]}.`); return; }
    if (await saveShortcuts({ ...prefs.shortcuts, [action]: chord })) {
      setCapturingShortcut(null);
      setShortcutDraft("");
      notify(`${shortcutNames[action]} shortcut updated`);
    }
  };
  const captureShortcut = async (action: ShortcutAction, event: KeyboardEvent) => {
    event.preventDefault();
    event.stopPropagation();
    if (event.key === "Escape") { setCapturingShortcut(null); setShortcutDraft(""); return; }
    const chord = chordFor(event);
    if (!chord) return;
    if (!event.metaKey && !event.ctrlKey && !event.altKey) { notify("Use Command, Control, or Alt with a key."); return; }
    await applyShortcut(action, chord);
  };
  useEffect(() => {
    if (settingsOpen) return;
    setCapturingShortcut(null);
    setShortcutDraft("");
  }, [settingsOpen]);
  useEffect(() => {
    if (!capturingShortcut || !settingsOpen) return;
    const focus = requestAnimationFrame(() => shortcutCaptureRef.current?.focus());
    const record = (event: KeyboardEvent) => {
      if (event.key === "Tab") return;
      if (event.target instanceof Element && event.target.closest(".shortcut-editor")) return;
      void captureShortcut(capturingShortcut, event);
    };
    document.addEventListener("keydown", record, true);
    return () => {
      cancelAnimationFrame(focus);
      document.removeEventListener("keydown", record, true);
    };
  }, [capturingShortcut, settingsOpen, prefs.shortcuts]);

  /** Make `id` the current row: alone, toggled in or out (Cmd/Ctrl), or as the end of a Shift range. */
  const selectResult = (id: string, how: "only" | "toggle" | "extend" = "only") => {
    setSelectedId(id);
    setSelection(previous => how === "toggle" ? toggleSelection(previous, id) : how === "extend" ? extendSelection(previous, visibleIds, id) : selectOnly(id));
  };
  const focusResult = (id: string) => {
    const index = visible.findIndex(item => item.id === id);
    if (virtual && index >= 0 && resultsRef.current) {
      const element = resultsRef.current;
      const targetTop = listHeadHeight + index * rowHeight;
      if (targetTop < element.scrollTop || targetTop + rowHeight > element.scrollTop + element.clientHeight) {
        element.scrollTop = Math.max(0, targetTop - element.clientHeight / 3);
        setResultScroll(element.scrollTop);
      }
    }
    focusLater(() => {
      // A dialog opened in the meantime (such as Copy To from a shortcut) keeps focus.
      if (document.activeElement?.closest("[role='dialog']")) return null;
      return document.querySelector<HTMLElement>(`[data-result-id="${CSS.escape(id)}"]`);
    }, 2);
  };
  const focusResults = () => {
    if (selected) focusResult(selected.id);
    else resultsRef.current?.focus();
  };
  /** Moves keyboard focus to the next or previous profile header or folder row in the sidebar. */
  const moveInSidebar = (from: HTMLElement, step: 1 | -1) => {
    const rows = [...document.querySelectorAll<HTMLElement>("#folder-sidebar [data-profile-id], #folder-sidebar [data-folder-id]")];
    const index = rows.indexOf(from);
    rows[Math.max(0, Math.min(rows.length - 1, index + step))]?.focus();
  };
  const focusFolder = (id: string) => focusLater(() => document.querySelector<HTMLElement>(`[data-folder-id="${CSS.escape(id)}"]`));
  const setResultCollapsed = (id: string, collapsed: boolean) => {
    setCollapsedResults(previous => {
      const next = new Set(previous);
      if (collapsed) next.add(id);
      else {
        next.delete(id);
        for (const descendant of folderBranchIds(tree.children, id).slice(1)) next.add(descendant);
      }
      return next;
    });
  };
  const setNavCollapsed = (id: string, collapsed: boolean) => {
    setCollapsedNav(previous => {
      const next = new Set(previous);
      if (collapsed) next.add(id);
      else {
        next.delete(id);
        for (const descendant of folderBranchIds(folderChildren, id).slice(1)) next.add(descendant);
      }
      return next;
    });
  };
  const setProfileFolded = (id: string, folded: boolean) => {
    setFoldedProfiles(previous => {
      if (previous.has(id) === folded) return previous;
      const next = new Set(previous);
      if (folded) next.add(id);
      else next.delete(id);
      return next;
    });
  };
  /** The profile whose header (name or fold button) contains the element, if any. */
  const profileIdAt = (element: HTMLElement) => {
    const header = element.closest<HTMLElement>("[data-profile-id], [data-profile-fold]");
    return header ? header.dataset.profileId ?? header.dataset.profileFold : undefined;
  };
  /** Collapses every folder of a profile (the profile stays open), or expands them all and opens the profile. */
  const changeProfileBranch = (profileId: string, collapsed: boolean) => {
    const ids = allItems.filter(item => item.kind === "folder" && item.source.profileId === profileId).map(item => item.id);
    setCollapsedNav(previous => {
      const next = new Set(previous);
      for (const id of ids) collapsed ? next.add(id) : next.delete(id);
      return next;
    });
    if (!collapsed) setProfileFolded(profileId, false);
  };
  const changeFolderBranch = (surface: FolderSurface, id: string, collapsed: boolean) => {
    const branch = folderBranchIds(surface === "nav" ? folderChildren : tree.children, id);
    const update = (previous: Set<string>) => {
      const next = new Set(previous);
      for (const folderId of branch) collapsed ? next.add(folderId) : next.delete(folderId);
      return next;
    };
    (surface === "nav" ? setCollapsedNav : setCollapsedResults)(update);
    if (surface === "results") selectResult(id);
    setContextMenu(null);
    surface === "nav" ? focusFolder(id) : focusResult(id);
  };
  const menuItemFor = (menu: ContextMenuState): Item | null =>
    menu.surface === "nav" ? folderMap.get(menu.id) || null : visible.find(item => item.id === menu.id) || null;
  // A right-click inside a multi-selection of results acts on all of it.
  // In the sidebar, a right-click inside several selected folders acts on everything inside them.
  const selectionMenu = contextMenu?.surface === "results" ? selectionCount > 1 && selection.ids.has(contextMenu.id)
    : contextMenu?.surface === "nav" && scopedFolders.length > 1 && options.scopeIds.includes(contextMenu.id);
  const selectedItems = useMemo(() => listed.filter(item => selection.ids.has(item.id)), [listed, selection]);
  /**
   * Whether an action on result `id` covers the selection: a pointer action when `id` is part of a multi-selection;
   * a keyboard action also when something is ticked and the focused row is not (focus moved with Command/Control+arrows).
   */
  const actsOnSelection = (id: string, fromKeyboard: boolean) => selectionCount > 1 && selection.ids.has(id) || (fromKeyboard && selectionCount > 0 && !selection.ids.has(id));
  const selectionBookmarks = (surface: MenuSurface = "results") => surface === "nav"
    ? bookmarksOf(scopedFolders, allChildren)
    : bookmarksOf(selectedItems, tree.children);
  const selectionAllLocal = (surface: MenuSurface) => (surface === "nav" ? scopedFolders : selectedItems).every(isLocal);
  const menuActions = contextMenu ? selectionMenu ? selectionMenuActions(selectionBookmarks(contextMenu.surface).length, { copy: labelFor(bindings.copy), reveal: "", expandAll: "", collapseAll: "", copyTo: labelFor(bindings.copyTo), moveTo: labelFor(bindings.moveTo) }, selectionAllLocal(contextMenu.surface)) : (() => {
    const item = menuItemFor(contextMenu);
    return item ? menuActionsFor(contextMenu.surface, item, { copy: labelFor(bindings.copy), reveal: labelFor(bindings.reveal), expandAll: labelFor(bindings.expandAll), collapseAll: labelFor(bindings.collapseAll), copyTo: labelFor(bindings.copyTo), moveTo: labelFor(bindings.moveTo) }) : [];
  })() : [];
  const openContextMenu = (surface: MenuSurface, id: string, x: number, y: number) => {
    setProfileMenu(null);
    // Right-clicking inside a multi-selection keeps it, so menu actions can apply to all of it.
    if (surface === "results") selection.ids.has(id) ? setSelectedId(id) : selectResult(id);
    const item = surface === "nav" ? folderMap.get(id) : visible.find(entry => entry.id === id);
    const count = item ? menuActionsFor(surface, item, { copy: "", reveal: "", expandAll: "", collapseAll: "", copyTo: "", moveTo: "" }).length : 4;
    const width = 250, height = count * 32 + 40;
    setContextMenu({ surface, id, x: Math.max(8, Math.min(x, window.innerWidth - width - 8)), y: Math.max(8, Math.min(y, window.innerHeight - height - 8)) });
  };
  const openContextMenuAt = (surface: MenuSurface, id: string, event: React.MouseEvent<HTMLElement>) => {
    event.preventDefault();
    openContextMenu(surface, id, event.clientX, event.clientY);
  };
  const closeContextMenu = (restoreFocus: boolean) => {
    if (!contextMenu) return;
    setContextMenu(null);
    if (restoreFocus) contextMenu.surface === "nav" ? focusFolder(contextMenu.id) : focusResult(contextMenu.id);
  };
  const openItem = async (item: Item | null) => {
    if (!item) return;
    if (item.kind === "folder") {
      if (tree.children.get(item.id)?.length && collapsedResults.has(item.id)) setResultCollapsed(item.id, false);
      else updateOptions({ scopeIds: [item.id], scopeProfileId: null });
      return;
    }
    if (!inTauri) { notify("Sample bookmark · Open it from the desktop app with a real profile."); return; }
    try { await native.openBookmark(item.url); }
    catch (error) { notify(String(error)); }
  };
  const copyItem = async (item: Item | null) => {
    if (!item) return;
    try { await navigator.clipboard.writeText(itemCopyText(item, folderMap)); notify(item.kind === "folder" ? "Path copied" : "URL copied"); }
    catch { notify("Clipboard unavailable"); }
  };
  const counted = (count: number, one: string, many: string) => `${count.toLocaleString()} ${count === 1 ? one : many}`;
  const copyUrls = async (bookmarks: Bookmark[]) => {
    if (!bookmarks.length) { notify("No bookmarks in the selection"); return; }
    try { await navigator.clipboard.writeText(bookmarks.map(bookmark => bookmark.url).join("\n")); notify(`Copied ${counted(bookmarks.length, "URL", "URLs")}`); }
    catch { notify("Clipboard unavailable"); }
  };
  const openBookmarks = async (bookmarks: Bookmark[]) => {
    if (!inTauri) { notify("Sample bookmarks · Open them from the desktop app with a real profile."); return; }
    for (const bookmark of bookmarks) {
      try { await native.openBookmark(bookmark.url); }
      catch (error) { notify(String(error)); return; }
    }
    notify(`Opened ${counted(bookmarks.length, "bookmark", "bookmarks")}`);
  };
  /** Opens a selection's bookmarks, asking first when there are more than 10. Then `returnFocus` runs. */
  const openAll = (bookmarks: Bookmark[], returnFocus: () => void) => {
    if (!bookmarks.length) { notify("No bookmarks in the selection"); returnFocus(); return; }
    if (bookmarks.length <= 10) { returnFocus(); void openBookmarks(bookmarks); return; }
    const count = counted(bookmarks.length, "bookmark", "bookmarks");
    setConfirmState({ title: `Open ${count}?`, description: `Each one opens in your default browser.`, action: `Open ${count}`, onConfirm: () => void openBookmarks(bookmarks), returnFocus });
  };
  const closeConfirm = () => {
    confirmState?.returnFocus();
    setConfirmState(null);
  };
  /** Show in sidebar: open the sidebar and every folder above the target, then focus it. The search is unchanged. */
  const revealInSidebar = (item: Item) => {
    const targetId = item.kind === "folder" ? item.id : item.parentId;
    if (!targetId || !folderMap.has(targetId)) { notify("This item's folder isn't in the sidebar"); return; }
    const ancestors = folderPath(targetId, folderMap).slice(0, -1).map(folder => folder.id);
    setLeftSidebarOpen(true);
    setFoldersOpen(true);
    setProfileFolded(folderMap.get(targetId)!.source.profileId, false);
    setCollapsedNav(previous => {
      if (!ancestors.some(id => previous.has(id))) return previous;
      const next = new Set(previous);
      for (const id of ancestors) next.delete(id);
      return next;
    });
    setRevealedId(targetId);
    focusLater(() => document.querySelector<HTMLElement>(`[data-folder-id="${CSS.escape(targetId)}"]`), 2, row => row.scrollIntoView({ block: "nearest" }));
  };
  useEffect(() => {
    if (!revealedId) return;
    const timer = window.setTimeout(() => setRevealedId(null), 1600);
    return () => window.clearTimeout(timer);
  }, [revealedId]);
  // A copy can finish after other settings changed, so build on the latest preferences, not the ones it started with.
  const latestPrefs = useRef(prefs);
  latestPrefs.current = prefs;
  const copyFlow = useCopyTo({
    localApi, local: data[LOCAL_ID], lastUsed: prefs.copyTargetId, applyLocal, notify, undoAction,
    saveLastUsed: id => {
      if (latestPrefs.current.copyTargetId === id) return;
      const next = { ...latestPrefs.current, copyTargetId: id };
      setPrefs(next);
      if (inTauri) native.savePreferences(next).catch(error => notify(String(error)));
    }
  });
  /**
   * Copy To from a row: in the results, the row or the selection it is in, with what the results list
   * under each folder; in the sidebar, the folder or the selected folders, with everything inside them.
   */
  const startCopy = (surface: MenuSurface, id: string, fromKeyboard = false) => {
    const inSelection = surface === "results" ? actsOnSelection(id, fromKeyboard) : scopedFolders.length > 1 && options.scopeIds.includes(id);
    const picked: Item[] = surface === "results"
      ? inSelection ? selectedItems : visible.filter(item => item.id === id)
      : inSelection ? scopedFolders : [folderMap.get(id)].filter((folder): folder is Folder => Boolean(folder));
    const { parents, children } = surface === "results" ? tree : allTree;
    const roots = copyRoots(picked, parents);
    if (!roots.length) return;
    copyFlow.start({
      title: copyTitle(roots.map(item => surface === "results" && item.kind === "folder"
        ? { name: item.name, found: resultBookmarksUnder(tree.children, item.id).length, total: bookmarkCounts.get(item.id) || 0 }
        : { name: item.name })),
      nodes: copyTree(roots, children),
      exclude: new Set(roots.filter(item => item.kind === "folder" && isLocal(item)).map(item => item.id)),
      returnFocus: () => surface === "nav" ? focusFolder(id) : focusResult(id)
    });
  };
  /** Move To from a row: the row or the selection it is in, when every item is in Local folders. */
  const startMove = (surface: MenuSurface, id: string, fromKeyboard = false) => {
    const inSelection = surface === "results" ? actsOnSelection(id, fromKeyboard) : scopedFolders.length > 1 && options.scopeIds.includes(id);
    const picked: Item[] = surface === "results"
      ? inSelection ? selectedItems : visible.filter(item => item.id === id)
      : inSelection ? scopedFolders : [folderMap.get(id)].filter((folder): folder is Folder => Boolean(folder));
    const roots = copyRoots(picked, (surface === "results" ? tree : allTree).parents);
    if (!roots.length) return;
    if (!roots.every(isLocal)) { notify("Only items in Local folders can be moved"); return; }
    const parentIds = new Set(roots.map(item => item.parentId));
    const [onlyParent] = parentIds;
    copyFlow.start({
      title: moveTitle(roots.map(item => item.name)),
      nodes: roots.map(item => ({ kind: item.kind, name: item.name, children: [] })),
      moveIds: roots.map(item => item.id),
      exclude: new Set(roots.filter(item => item.kind === "folder").map(item => item.id)),
      // The folder they are all in already is no place to move them to.
      hide: new Set(parentIds.size === 1 && onlyParent ? [onlyParent] : []),
      returnFocus: () => surface === "nav" ? focusFolder(id) : focusResult(id)
    });
  };
  const runMenuAction = (action: MenuActionId) => {
    if (!contextMenu) return;
    if (action === "copyUrls") { closeContextMenu(true); void copyUrls(selectionBookmarks(contextMenu.surface)); return; }
    if (action === "copyTo") { setContextMenu(null); startCopy(contextMenu.surface, contextMenu.id); return; }
    if (action === "moveTo") { setContextMenu(null); startMove(contextMenu.surface, contextMenu.id); return; }
    if (action === "openAll") {
      const { surface, id } = contextMenu;
      setContextMenu(null);
      openAll(selectionBookmarks(surface), () => surface === "nav" ? focusFolder(id) : focusResult(id));
      return;
    }
    const item = menuItemFor(contextMenu);
    if (!item) { setContextMenu(null); return; }
    // Move up and Move down belong to the profile group menu, never to an item's menu.
    if (action === "reveal" || action === "moveUp" || action === "moveDown" || action === "moveBlockUp" || action === "moveBlockDown" || action === "profileExpandAll" || action === "profileCollapseAll") { setContextMenu(null); if (action === "reveal") revealInSidebar(item); return; }
    if (action === "expandAll" || action === "collapseAll") { changeFolderBranch(contextMenu.surface, item.id, action === "collapseAll"); return; }
    if (action === "open" || action === "copy") {
      closeContextMenu(true);
      void (action === "open" ? openItem(item) : copyItem(item));
      return;
    }
    // The dialog takes focus now and hands it back to the row when it closes.
    dialogReturn.current = { surface: contextMenu.surface, id: contextMenu.id };
    setContextMenu(null);
    openLocalDialog(action, item);
  };
  const closeLocalDialog = () => {
    setLocalDialog(null);
    const target = dialogReturn.current;
    dialogReturn.current = null;
    if (target) target.surface === "nav" ? focusFolder(target.id) : focusResult(target.id);
  };
  const openLocalDialog = (action: "newFolder" | "newBookmark" | "edit" | "delete", item: Item) => {
    if (!isLocal(item)) return;
    if (action === "newFolder" && item.kind === "folder") setLocalDialog({ mode: "newFolder", parentId: item.id, parentName: item.name });
    else if (action === "newBookmark" && item.kind === "folder") setLocalDialog({ mode: "newBookmark", parentId: item.id, parentName: item.name });
    else if (action === "edit") setLocalDialog(item.kind === "folder" ? { mode: "rename", item } : { mode: "editBookmark", item });
    else if (action === "delete") {
      const branch = item.kind === "folder" ? new Set(folderBranchIds(folderChildren, item.id)) : new Set<string>();
      const bookmarks = item.kind === "folder" ? allItems.filter(entry => entry.kind === "bookmark" && branch.has(entry.parentId || "")).length : 0;
      setLocalDialog({ mode: "delete", item, folders: Math.max(0, branch.size - 1), bookmarks });
    }
  };
  const submitLocalDialog = async (dialog: LocalDialogState, { name, url }: LocalDialogValues): Promise<string | null> => {
    let change: LocalChange;
    try {
      switch (dialog.mode) {
        case "newFolder": change = await localApi.createFolder(dialog.parentId, name); break;
        case "newBookmark": change = await localApi.addBookmark(dialog.parentId, name, url); break;
        case "rename": change = await localApi.rename(dialog.item.id, name); break;
        case "editBookmark": change = await localApi.updateBookmark(dialog.item.id, name, url); break;
        case "delete": change = await localApi.remove(dialog.item.id); break;
      }
    } catch (error) { return String(error); }
    applyLocal(change.data, change.history);
    closeLocalDialog();
    const parentId = dialog.mode === "newFolder" || dialog.mode === "newBookmark" ? dialog.parentId : null;
    // A new item is in Local: show Local if it is folded, so the item can be seen.
    if (dialog.mode === "newFolder" || dialog.mode === "newBookmark") setProfileFolded(LOCAL_ID, false);
    if (parentId) setCollapsedNav(previous => { if (!previous.has(parentId)) return previous; const next = new Set(previous); next.delete(parentId); return next; });
    if (change.id) selectResult(change.id);
    notify({
      newFolder: "Folder created", newBookmark: `Bookmark added to ${dialog.mode === "newBookmark" ? dialog.parentName : ""}`,
      rename: "Folder renamed", editBookmark: "Bookmark saved", delete: `${dialog.mode === "delete" && dialog.item.kind === "folder" ? "Folder" : "Bookmark"} deleted`
    }[dialog.mode], change.recorded ? undoAction : undefined);
    return null;
  };
  /** Undoes or redoes the latest local change, one at a time, and shows the item it was about. */
  const historyBusy = useRef(false);
  const runHistory = async (direction: "undo" | "redo") => {
    // A copy or move still running would land after the undo and show what it undid.
    if (historyBusy.current || copyingRef.current) return;
    historyBusy.current = true;
    try {
      const done = await (direction === "undo" ? localApi.undo() : localApi.redo());
      applyLocal(done.data, done.history);
      if (done.id) {
        setProfileFolded(LOCAL_ID, false);
        const parentId = [...done.data.folders, ...done.data.bookmarks].find(item => item.id === done.id)?.parentId;
        if (parentId) setCollapsedNav(previous => { if (!previous.has(parentId)) return previous; const next = new Set(previous); next.delete(parentId); return next; });
        selectResult(done.id);
      }
      notify(`${direction === "undo" ? "Undid" : "Redid"}: ${done.label}`, direction === "undo" ? redoAction : undoAction);
    } catch (error) { notify(String(error)); }
    finally { historyBusy.current = false; }
  };
  runHistoryRef.current = runHistory;
  const copyingRef = useRef(false);
  copyingRef.current = copyFlow.copying;
  // macOS Edit › Undo and Redo. The same keys may already have run it from the keyboard just before.
  const historyKeyAt = useRef(-Infinity);
  useEffect(() => {
    let stop = () => {};
    let live = true;
    onHistoryMenu(direction => {
      if (performance.now() - historyKeyAt.current < 500) return;
      if ((document.activeElement as HTMLElement | null)?.closest?.(textFieldSelector)) { document.execCommand(direction); return; }
      if (document.querySelector("[role='dialog']")) return;
      void runHistoryRef.current(direction);
    }).then(unlisten => { if (live) stop = unlisten; else unlisten(); }, () => {});
    return () => { live = false; stop(); };
  }, [onHistoryMenu]);
  const reset = () => {
    setOptions(defaultOptions);
    setCollapsedResults(new Set(result.items.filter(item => item.kind === "folder").map(item => item.id)));
    setSelectedId(null);
    setSelection(emptySelection);
    queryRef.current?.focus();
    notify("Search and filters reset");
  };
  const focusSearch = (field: "query" | "refine") => {
    const input = field === "query" ? queryRef.current : refineRef.current;
    if (field === "query") mainRef.current?.scrollTo({ top: 0, behavior: "auto" });
    else input?.scrollIntoView({ block: "center", inline: "nearest", behavior: "auto" });
    requestAnimationFrame(() => {
      input?.focus({ preventScroll: true });
      input?.select();
    });
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // The dialog handles its own keys, including Escape.
      if (localDialog || confirmState) return;
      // Copy To handles its own keys; Escape still closes it if focus has moved out of it.
      if (copyFlow.open) { if (event.key === "Escape") { event.preventDefault(); copyFlow.cancel(); } return; }
      if (capturingShortcut) {
        if (event.key === "Escape") { event.preventDefault(); setCapturingShortcut(null); setShortcutDraft(""); }
        return;
      }
      const chord = chordFor(event);
      // Undo and Redo of local changes; text fields keep their own undo of typing.
      if (chord === bindings.undo || chord === bindings.redo || (!mac && chord === "Ctrl+Y")) {
        if (settingsOpen || (event.target as HTMLElement).closest?.(textFieldSelector)) return;
        event.preventDefault();
        historyKeyAt.current = performance.now();
        void runHistoryRef.current(chord === bindings.undo ? "undo" : "redo");
        return;
      }
      // Cmd/Ctrl+1–9 goes to a profile group in sidebar order; 0 goes back to All bookmarks.
      // A digit chord saved for another action before these existed keeps doing that action.
      const digit = Object.values(bindings).includes(chord ?? "") ? undefined : profileDigitOf(chord);
      const group = digit === undefined ? undefined : digit === "0" ? null : profileGroups[Number(digit) - 1];
      if (group !== undefined) {
        event.preventDefault(); setSettingsOpen(false); if (group) setProfileFolded(group.id, false); chooseProfile(group ? group.id : null);
        // Keyboard focus follows into the sidebar, which opens if it is hidden.
        setLeftSidebarOpen(true);
        if (group) setFoldersOpen(true);
        const selector = group ? `[data-profile-id="${CSS.escape(group.id)}"]` : "[data-all-bookmarks]";
        focusLater(() => document.querySelector<HTMLElement>(selector), 2);
        return;
      }
      if (chord === bindings.find) {
        event.preventDefault(); setSettingsOpen(false); setOptions(previous => ({ ...previous, refine: "" }));
        focusSearch("query"); return;
      }
      if (chord === bindings.refine) {
        event.preventDefault(); setSettingsOpen(false); focusSearch("refine"); return;
      }
      if (chord === bindings.results) {
        event.preventDefault(); setSettingsOpen(false);
        focusResults();
        return;
      }
      if (chord === bindings.settings) {
        event.preventDefault(); setSettingsOpen(true); return;
      }
      if (!settingsOpen && (chord === bindings.expandAll || chord === bindings.collapseAll)) {
        const target = event.target as HTMLElement;
        const profileId = profileMenu?.id ?? profileIdAt(target);
        if (profileId) {
          event.preventDefault();
          changeProfileBranch(profileId, chord === bindings.collapseAll);
          return;
        }
        const navId = target.closest<HTMLElement>("[data-folder-id]")?.dataset.folderId;
        const resultId = target.closest<HTMLElement>("[data-result-id]")?.dataset.resultId;
        const menuFolder = contextMenu && (contextMenu.surface === "nav" || folderMap.has(contextMenu.id)) ? contextMenu : null;
        const branch = menuFolder || (navId ? { surface: "nav" as const, id: navId }
          : resultId && folderMap.has(resultId) ? { surface: "results" as const, id: resultId }
          : selected?.kind === "folder" ? { surface: "results" as const, id: selected.id } : null);
        if (branch) {
          event.preventDefault();
          changeFolderBranch(branch.surface, branch.id, chord === bindings.collapseAll);
          return;
        }
      }
      // Copy To and Move To act on the open menu's item, else the focused row, else the selected results, wherever focus is.
      if (!settingsOpen && (chord === bindings.copyTo || chord === bindings.moveTo)) {
        const target = event.target as HTMLElement;
        const navId = target.closest<HTMLElement>("[data-folder-id]")?.dataset.folderId;
        const resultId = target.closest<HTMLElement>("[data-result-id]")?.dataset.resultId;
        const current = visible.find(item => selection.ids.has(item.id)) || selected;
        const source = contextMenu ? { surface: contextMenu.surface, id: contextMenu.id }
          : navId ? { surface: "nav" as const, id: navId }
          : resultId ? { surface: "results" as const, id: resultId }
          : current ? { surface: "results" as const, id: current.id } : null;
        if (source) {
          event.preventDefault();
          setContextMenu(null);
          (chord === bindings.copyTo ? startCopy : startMove)(source.surface, source.id, true);
          return;
        }
      }
      if (event.key === "Escape") {
        event.preventDefault();
        if (contextMenu) { closeContextMenu(true); return; }
        if (profileMenu) { closeProfileMenu(true); return; }
        if (settingsOpen) { setSettingsOpen(false); return; }
        if (refreshOpen || syntaxOpen) { setRefreshOpen(false); setSyntaxOpen(false); return; }
        if (selectionCount > 1) { setSelection(selected ? selectOnly(selected.id) : emptySelection); return; }
        if (performance.now() - escapeAt.current < 700) { escapeAt.current = 0; reset(); }
        else { escapeAt.current = performance.now(); notify("Press Escape again to reset"); }
        return;
      }
      if (settingsOpen) return;
      const target = event.target as HTMLElement;
      if (event.key === "ArrowDown" && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey
        && (target === queryRef.current || target === refineRef.current)) {
        event.preventDefault();
        focusResults();
        return;
      }
      if (chord === (mac ? "Meta+A" : "Ctrl+A") && resultsRef.current?.contains(target)) {
        event.preventDefault();
        setSelection(previous => selectAll(previous, visibleIds));
        return;
      }
      const resultRow = target.closest<HTMLElement>("[data-result-id]");
      const navRow = target.closest<HTMLElement>("[data-folder-id]");
      const profileHeader = target.closest<HTMLElement>("[data-profile-id], [data-profile-fold]");
      if (profileHeader && (event.key === "ContextMenu" || chord === "Shift+F10")) {
        event.preventDefault();
        const rect = profileHeader.getBoundingClientRect();
        openProfileMenuAt(profileIdAt(profileHeader)!, rect.left + 24, rect.bottom);
        return;
      }
      if (profileHeader && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) {
        event.preventDefault();
        const id = profileIdAt(profileHeader)!;
        const header = document.querySelector<HTMLElement>(`[data-profile-id="${CSS.escape(id)}"]`);
        if (event.key === "ArrowUp" || event.key === "ArrowDown") { if (header) moveInSidebar(header, event.key === "ArrowDown" ? 1 : -1); return; }
        if (event.key === "ArrowLeft") { setProfileFolded(id, true); return; }
        // Right shows a folded profile, or goes to its first folder.
        if (foldedProfiles.has(id)) { setProfileFolded(id, false); return; }
        const first = (folderChildren.get("") || []).find(folder => folder.source.profileId === id);
        if (first) focusFolder(first.id);
        return;
      }
      if (resultRow) {
        const id = resultRow.dataset.resultId!;
        const index = visible.findIndex(item => item.id === id);
        const item = visible[index];
        if (!item) return;
        if (chord === bindings.copy) {
          event.preventDefault();
          void (actsOnSelection(id, true) ? copyUrls(selectionBookmarks()) : copyItem(item));
          return;
        }
        if (chord === bindings.reveal) { event.preventDefault(); revealInSidebar(item); return; }
        if (event.key === "ContextMenu" || chord === "Shift+F10") {
          event.preventDefault();
          const rect = resultRow.getBoundingClientRect();
          openContextMenu("results", id, rect.left + 24, rect.bottom);
          return;
        }
        // Space ticks the focused row in or out (Shift: a range); the row button's own click must not fire too.
        if (event.key === " " && !event.altKey && !event.ctrlKey && !event.metaKey) {
          event.preventDefault();
          selectResult(id, event.shiftKey ? "extend" : "toggle");
          return;
        }
        if (event.key === "ArrowDown" || event.key === "ArrowUp" || event.key === "Home" || event.key === "End") {
          event.preventDefault();
          // Command/Control moves the focus only, keeping the ticks, so Space can tick rows that are apart.
          const moveOnly = !event.shiftKey && !event.altKey && (mac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey);
          const next = event.key === "Home" ? 0 : event.key === "End" ? visible.length - 1 : Math.max(0, Math.min(visible.length - 1, index + (event.key === "ArrowDown" ? 1 : -1)));
          if (moveOnly) setSelectedId(visible[next].id);
          else selectResult(visible[next].id, event.shiftKey ? "extend" : "only");
          focusResult(visible[next].id); return;
        }
        if (event.key === "ArrowRight" && item.kind === "folder") {
          event.preventDefault();
          if (collapsedResults.has(id)) setResultCollapsed(id, false);
          else { const child = tree.children.get(id)?.[0]; if (child) { selectResult(child.id); focusResult(child.id); } }
        }
        if (event.key === "ArrowLeft") {
          event.preventDefault();
          if (item.kind === "folder" && !collapsedResults.has(id)) setResultCollapsed(id, true);
          else { const parent = tree.parents.get(id); if (parent) { selectResult(parent); focusResult(parent); } }
        }
        if (event.key === "Enter") { event.preventDefault(); setSelectedId(id); void openItem(item); }
      } else if (navRow) {
        const id = navRow.dataset.folderId!;
        if (event.key === "ContextMenu" || chord === "Shift+F10") {
          event.preventDefault();
          const rect = navRow.getBoundingClientRect();
          openContextMenu("nav", id, rect.left + 24, rect.bottom);
          return;
        }
        const children = folderChildren.get(id) || [];
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault(); moveInSidebar(navRow, event.key === "ArrowDown" ? 1 : -1);
        }
        if (event.key === "ArrowRight") {
          event.preventDefault();
          if (children.length && collapsedNav.has(id)) { setNavCollapsed(id, false); focusFolder(id); }
          else if (children.length) focusFolder(children[0].id);
        }
        if (event.key === "ArrowLeft") {
          event.preventDefault();
          if (children.length && !collapsedNav.has(id)) { setNavCollapsed(id, true); focusFolder(id); }
          else {
            const folder = folderMap.get(id);
            if (folder?.parentId) focusFolder(folder.parentId);
            else if (folder) document.querySelector<HTMLElement>(`[data-profile-id="${CSS.escape(folder.source.profileId)}"]`)?.focus();
          }
        }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  });

  /** Sidebar click: one folder, toggle one (Cmd/Ctrl), or a Shift range over the visible folder rows. */
  const chooseFolder = (id: string, how: "only" | "toggle" | "extend") => {
    const order = [...document.querySelectorAll<HTMLElement>("[data-folder-id]")].map(row => row.dataset.folderId!);
    // The scope can change elsewhere (All bookmarks, Enter on a result folder, reset); only a still-selected end counts.
    const kept = (id: string | null) => id && options.scopeIds.includes(id) ? id : null;
    const current: Selection = { ids: new Set(options.scopeIds), anchor: kept(navEnds.anchor), focus: kept(navEnds.focus) };
    const next = how === "toggle" ? toggleSelection(current, id) : how === "extend" ? extendSelection(current, order, id) : selectOnly(id);
    setNavEnds({ anchor: next.anchor, focus: next.focus });
    // Keep folders hidden inside a collapsed parent; they are still selected.
    const hidden = [...next.ids].filter(folderId => !order.includes(folderId));
    updateOptions({ scopeIds: [...selectedInOrder(next, order), ...hidden], scopeProfileId: null });
  };
  const navigationGroups = useMemo(() => {
    const renderFolder = (folder: Folder, level: number): React.ReactNode => {
      const children = folderChildren.get(folder.id) || [];
      const open = !collapsedNav.has(folder.id);
      return <div key={folder.id}>
        <button type="button" className={`nav-row ${options.scopeIds.includes(folder.id) ? "active" : ""} ${revealedId === folder.id ? "revealed" : ""}`}
          role="treeitem" aria-level={level} aria-expanded={children.length ? open : undefined} aria-selected={options.scopeIds.includes(folder.id)}
          data-folder-id={folder.id} style={{ "--level": level - 1 } as React.CSSProperties}
          onContextMenu={event => openContextMenuAt("nav", folder.id, event)}
          onClick={event => {
            if ((event.target as HTMLElement).closest("[data-branch]") && children.length) {
              setNavCollapsed(folder.id, open);
            } else {
              chooseFolder(folder.id, event.shiftKey ? "extend" : (mac ? event.metaKey : event.ctrlKey) ? "toggle" : "only");
            }
            // WebKit does not focus a clicked button; focus the row so the arrow keys work from it. Now, not a
            // frame later, so a click on the search box right after it keeps its focus.
            event.currentTarget.focus();
          }}>
          <span className={`branch ${open ? "open" : ""} ${children.length ? "" : "leaf"}`} data-branch aria-hidden="true"><Icons.chevron /></span>
          <span className="nav-icon"><Icons.folder /></span>
          <span className="nav-label">{folder.name}</span>
          {showBookmarkCounts && <span className="count" title="Bookmarks including subfolders" aria-label={`${bookmarkCounts.get(folder.id) || 0} bookmarks including subfolders`}>{bookmarkCounts.get(folder.id) || 0}</span>}
        </button>
        {open && children.map(child => renderFolder(child, level + 1))}
      </div>;
    };
    const profileButton = (profileId: string, content: ReactNode) => <button type="button" data-profile-id={profileId} className={`nav-profile ${options.scopeProfileId === profileId ? "active" : ""}`}
      aria-pressed={options.scopeProfileId === profileId} onClick={event => {
        chooseProfile(profileId);
        // WebKit does not focus a clicked button; focus the header so the arrow keys and shortcuts work from it.
        event.currentTarget.focus();
      }}>{content}</button>;
    const groupIds = profileGroups.map(group => group.id);
    const foldButton = (profileId: string, label: string) => {
      const folded = foldedProfiles.has(profileId);
      return <button type="button" className="nav-fold" draggable={false} data-profile-fold={profileId} aria-expanded={!folded}
        aria-label={`${folded ? "Show" : "Hide"} folders in ${label}`} title={`${folded ? "Show" : "Hide"} folders`}
        onClick={event => { event.stopPropagation(); setProfileFolded(profileId, !folded); }}>
        <span className={`branch ${folded ? "" : "open"}`} aria-hidden="true"><Icons.chevron /></span></button>;
    };
    const localFolders = (folderChildren.get("") || []).filter(folder => folder.source.profileId === LOCAL_ID);
    const localGroup = <div className="nav-group" key={LOCAL_ID}>
      <div className={`nav-group-label${dropClass("nav", LOCAL_ID)}`} draggable {...reorderDrag("nav", LOCAL_ID, groupIds, (id, targetId) => moveGroupRef.current(id, targetId), (id, targetId) => groupDropIndicatorRef.current(id, targetId))} onContextMenu={event => openProfileMenu(LOCAL_ID, event)}>{foldButton(LOCAL_ID, "Local")}{profileButton(LOCAL_ID, <><BrowserBadge browserId={localSource.browserId} /><span className="nav-group-name" title="Local folders, kept by Bookmarktivity on this computer">Local</span></>)}
        {errors[LOCAL_ID] && <span className="nav-flag error" title={errors[LOCAL_ID]}>Read failed</span>}
        {!errors[LOCAL_ID] && <button type="button" className="nav-add" aria-label="New local folder" title="New local folder" onClick={() => setLocalDialog({ mode: "newFolder", parentId: null, parentName: null })}><Icons.plus /></button>}</div>
      {!foldedProfiles.has(LOCAL_ID) && localFolders.map(folder => renderFolder(folder, 1))}
      {!foldedProfiles.has(LOCAL_ID) && !localFolders.length && !errors[LOCAL_ID] && data[LOCAL_ID] && <p className="sidebar-hint">Keep your own bookmarks here, separate from any browser. Choose + to create a folder, then right-click it to add bookmarks.</p>}
    </div>;
    const groups = new Map([[LOCAL_ID, localGroup], ...enabled.map(profile => [profile.id, <div className="nav-group" key={profile.id}>
      <div className={`nav-group-label${dropClass("nav", profile.id)}`} draggable {...reorderDrag("nav", profile.id, groupIds, (id, targetId) => moveGroupRef.current(id, targetId), (id, targetId) => groupDropIndicatorRef.current(id, targetId))} onContextMenu={event => openProfileMenu(profile.id, event)}>{foldButton(profile.id, sourceLabel(profile.browserId, profile.name))}{profileButton(profile.id, <><BrowserBadge browserId={profile.browserId} /><span className="nav-group-name" title={`${browserNames[profile.browserId]} · ${profile.name}`}>{sourceLabel(profile.browserId, profile.name)}</span></>)}
        {errors[profile.id] ? <span className="nav-flag error" title={errors[profile.id]}>Read failed</span> : data[profile.id]?.warning ? <span className="nav-flag warn" title={data[profile.id].warning || ""}>Possibly stale</span> : null}</div>
      {!foldedProfiles.has(profile.id) && (folderChildren.get("") || []).filter(folder => folder.source.profileId === profile.id).map(folder => renderFolder(folder, 1))}
    </div>] as const)]);
    return profileGroups.map(group => groups.get(group.id));
  }, [profileGroups, dropTarget, enabled, folderChildren, collapsedNav, foldedProfiles, options.scopeIds, options.scopeProfileId, navEnds, revealedId, showBookmarkCounts, bookmarkCounts, errors, data]);

  const scopeTrail = scopedFolder ? `${isLocal(scopedFolder) ? localSource.profileName : profileMap.get(scopedFolder.source.profileId)?.name} / ${folderPath(scopedFolder.id, folderMap).map(f => f.name).join(" / ")}`
    : scopedProfile ? scopedProfile.label : scopedFolders.length ? scopeNames : "All bookmarks";
  const settingsTabs = [
    { id: "profiles" as const, label: "Browser profiles", Icon: Icons.user },
    { id: "shortcuts" as const, label: "Keyboard shortcuts", Icon: Icons.keyboard }
  ];

  return <div className={`frame ${showBookmarkCounts ? "" : "no-counts"}`} ref={frameRef} style={{ gridTemplateColumns: `${leftSidebarOpen ? leftSidebarWidth : 0}px minmax(0, 1fr)` }}>
    {leftSidebarOpen && <aside className="sidebar" id="folder-sidebar" aria-label="Folder scope">
      <div className="side-brand"><img className="brand-mark" src={brandMark} alt="" /> Bookmarktivity</div>
      <nav className="side-scroll">
        <div className="side-label">Workspace</div>
        <button type="button" data-all-bookmarks className={`side-row ${!options.scopeIds.length && !scopedProfile ? "active" : ""}`} onClick={event => { chooseProfile(null); event.currentTarget.focus(); }}><Icons.grid /><span>All bookmarks</span><span className="count" title="Bookmarks in enabled profiles">{totalBookmarks}</span></button>
        <button type="button" className="side-section" aria-expanded={foldersOpen} onClick={() => setFoldersOpen(!foldersOpen)}><span>Your Folders</span><Icons.chevron /></button>
        {foldersOpen && <>
          <div className="folder-actions">
            <button type="button" onClick={() => setCollapsedNav(new Set(allItems.filter(item => item.kind === "folder").map(item => item.id)))}>Collapse all</button>
            <button type="button" onClick={() => setCollapsedNav(new Set())}>Expand all</button>
          </div>
          <div role="tree" aria-label="Folders" aria-multiselectable="true">
            {navigationGroups}
            {!enabled.length && <p className="sidebar-empty">No browser profiles enabled.</p>}
          </div>
        </>}
      </nav>
    </aside>}
    {leftSidebarOpen && <div className="resize-handle left-resize" role="separator" aria-label="Resize folders sidebar" aria-orientation="vertical" aria-valuemin={sidebarLimits.left.min} aria-valuemax={sidebarLimits.left.max} aria-valuenow={leftSidebarWidth} tabIndex={0} style={{ left: leftSidebarWidth - 4 }} onPointerDown={event => startSidebarResize("left", event)} onPointerMove={moveSidebarResize} onPointerUp={stopSidebarResize} onPointerCancel={stopSidebarResize} onKeyDown={event => sidebarResizeKey("left", event)} />}
    <div className="workspace">
      <header className="toolbar">
        <button type="button" className="icon-btn" aria-label={leftSidebarOpen ? "Hide folders" : "Show folders"} title={leftSidebarOpen ? "Hide folders" : "Show folders"} aria-controls={leftSidebarOpen ? "folder-sidebar" : undefined} aria-expanded={leftSidebarOpen} onClick={() => setLeftSidebarOpen(open => !open)}><Icons.panelLeft /></button>
        <div className="breadcrumb"><span>Workspace</span><Icons.chevron /><strong title={scopeTrail}>{scopeTrail}</strong></div>
        <label className="search"><Icons.search /><input ref={queryRef} type="search" aria-label="Search bookmarks" autoCorrect="off" autoCapitalize="off" spellCheck={false} placeholder={scopeLabel ? `Search in ${scopeLabel}…` : "Search by name, folder or URL…"} value={options.query} onChange={event => updateOptions({ query: event.target.value })} /><span className="key">{labelFor(bindings.find)}</span><button type="button" className="search-go" onClick={() => queryRef.current?.focus()}>Search</button></label>
        <div className="tool-group">
          <div className="reread-control"><button type="button" className="btn" disabled={busy || !inTauri} onClick={() => void refresh(enabled, allSourcesLabel)}><Icons.refresh />{busy ? "Re-reading…" : "Re-read all sources"}</button><button type="button" className="btn" disabled={busy || !enabled.length || !inTauri} aria-label="Choose re-read target" aria-haspopup="menu" aria-expanded={refreshOpen && !busy} onClick={() => setRefreshOpen(!refreshOpen)}><Icons.caret /></button>
            {refreshOpen && !busy && <div className="menu reread-menu" role="menu"><div className="menu-label">By source</div>{browserIds.map(browserId => {
              const targets = enabled.filter(profile => profile.browserId === browserId);
              return targets.length ? <button type="button" role="menuitem" key={browserId} onClick={() => void refresh(targets, browserNames[browserId])}><BrowserBadge browserId={browserId} />{browserNames[browserId]} <small>{targets.length} enabled</small></button> : null;
            })}<div className="menu-rule" /><div className="menu-label">By profile</div>{enabled.map(profile => <button type="button" role="menuitem" key={profile.id} onClick={() => void refresh([profile], profile.name)}><BrowserBadge browserId={profile.browserId} />{browserNames[profile.browserId]} · {profile.name}</button>)}</div>}
          </div>
          <span className="tool-sep" />
          <button type="button" className="icon-btn" aria-pressed={showBookmarkCounts} aria-label={showBookmarkCounts ? "Hide counts" : "Show counts"} title={showBookmarkCounts ? "Hide counts" : "Show counts"} onClick={() => setShowBookmarkCounts(show => !show)}><Icons.hash /></button>
          <button type="button" className="icon-btn" aria-label={rightSidebarOpen ? "Hide details" : "Show details"} title={rightSidebarOpen ? "Hide details" : "Show details"} aria-controls={rightSidebarOpen ? "details-sidebar" : undefined} aria-expanded={rightSidebarOpen} onClick={() => setRightSidebarOpen(open => !open)}><Icons.panelRight /></button>
          <button type="button" className="icon-btn" aria-label="Profiles & settings" title={`Profiles & settings (${labelFor(bindings.settings)})`} onClick={() => setSettingsOpen(true)}><Icons.settings /></button>
          <div className="segmented" role="group" aria-label="Appearance"><button type="button" aria-label="Light" title="Light" aria-pressed={prefs.theme !== "dark"} onClick={() => void saveTheme("light")}><Icons.sun /></button><button type="button" aria-label="Dark" title="Dark" aria-pressed={prefs.theme === "dark"} onClick={() => void saveTheme("dark")}><Icons.moon /></button></div>
        </div>
      </header>
      <div className="filterbar">
        <div className="filter-group" role="group" aria-label="Search in"><span className="filter-label">Search in</span>
          {(["name", "url", "folder"] as Field[]).map(field => <label className="pill" key={field}><input type="checkbox" checked={options.fields.includes(field)} onChange={event => updateOptions({ fields: event.target.checked ? [...options.fields, field] : options.fields.filter(value => value !== field) })} /><span>{field === "folder" ? "Folder name" : field === "url" ? "URL" : "Name"}</span></label>)}
          <label className="pill"><input type="checkbox" checked={options.regex} onChange={event => updateOptions({ regex: event.target.checked })} /><span>Regex</span></label>
        </div>
        <div className="syntax"><button type="button" className="link" aria-expanded={syntaxOpen} onClick={() => setSyntaxOpen(!syntaxOpen)}><Icons.help />Syntax guide</button>
          {syntaxOpen && <div className="syntax-menu"><strong>Query ideas</strong><p><code>name:"Project plan"</code> matches that exact text anywhere inside a longer name, even mid-word.</p><p><code>url:docs.example.com AND name:guide</code> combines fields.</p><p><code>OR</code> broadens a query. <code>folder:</code> matches the immediate folder name. A prefix searches its field even when it is not ticked. The folder list sets scope.</p><p>Regex mode treats the full primary query as an expression across the selected fields.</p></div>}
        </div>
        <div className="filter-group" role="radiogroup" aria-label="Search selected folder"><span className="filter-label">Search selected folder</span>
          {([["descendants", "Including descendants"], ["direct", "Direct contents only"]] as [ScopeMode, string][]).map(([mode, label]) => <label className="pill" key={mode}><input type="radio" name="scope-mode" checked={options.scopeMode === mode} onChange={() => updateOptions({ scopeMode: mode })} /><span>{label}</span></label>)}
        </div>
        <span className="filter-spacer" />
        <div className="filter-group"><label className="filter-label" htmlFor="sort">Sort by</label><select id="sort" value={options.sort} onChange={event => updateOptions({ sort: event.target.value as Sort })}><option value="relevance">Relevance</option><option value="alphabetical">Alphabetical</option>{hasDates && <option value="created">Date created</option>}{hasModified && <option value="modified">Date modified</option>}</select></div>
      </div>
      <div className="content" ref={contentRef} style={{ gridTemplateColumns: `minmax(0, 1fr) ${rightSidebarOpen ? rightSidebarWidth : 0}px` }}><main className="main" ref={mainRef}>
        <div className="result-head">
          <div className="result-heading"><h1>{options.query ? "Search results" : scopeLabel || "All bookmarks"}</h1><div className="caption">{searching ? "Searching bookmarks…" : result.error || `${result.items.length} matching items · ${visible.length} visible · Folders first`}<span className="selection-count" role="status">{selectionCount > 1 ? `${selectionCount} selected` : ""}</span></div></div>
          <label className="refine"><Icons.filter /><input ref={refineRef} type="search" aria-label="Search within results" autoCorrect="off" autoCapitalize="off" spellCheck={false} placeholder="Search within these results…" value={options.refine} onChange={event => updateOptions({ refine: event.target.value })} /><span className="key">{labelFor(bindings.refine)}</span></label>
        </div>
        <div className="source-status" role="status">
          <p className="status-line"><Icons.ok /><span>{status}</span></p>
          {Object.entries(errors).filter(([id]) => id === LOCAL_ID || prefs.enabledProfileIds.includes(id)).map(([id, error]) => <p className="status-item error" key={id}><Icons.error /><span><strong>{id === LOCAL_ID ? "Local folders" : profileMap.get(id) ? `${browserNames[profileMap.get(id)!.browserId]} · ${profileMap.get(id)!.name}` : id}</strong> {error}</span></p>)}
          {showStaleWarnings && snapshotWarnings.map(profile => <p className="status-item warn" key={profile.id}><Icons.warning /><span><strong>{browserNames[profile.browserId]} · {profile.name}</strong> {data[profile.id].warning}</span></p>)}
        </div>
        <div className="active-bar"><span className="chip accent">{enabled.length} enabled {enabled.length === 1 ? "profile" : "profiles"}</span>{snapshotWarnings.length > 0 && <button type="button" className="chip warn chip-toggle" aria-expanded={showStaleWarnings} title={showStaleWarnings ? "Hide stale snapshot details" : "Show stale snapshot details"} onClick={() => setShowStaleWarnings(show => !show)}>{snapshotWarnings.length} possibly stale {snapshotWarnings.length === 1 ? "profile" : "profiles"}<Icons.caret /></button>}{scopedProfile && <span className="chip">Profile: {scopedProfile.label} · {options.scopeMode === "direct" ? "top level only" : "all folders"}</span>}{scopedFolders.length > 0 && <span className="chip">{scopeNames} · {options.scopeMode === "direct" ? "direct only" : "with descendants"}</span>}{options.query && <span className="chip">Query: {options.query}</span>}{options.refine && <span className="chip">Within results: {options.refine}</span>}{result.matchedFolderIds.length > 0 && <span className="chip">Folder matches include contents</span>}<span className="chip">{options.regex ? "Regex mode" : `Fields: ${options.fields.join(", ") || "none"}`}</span></div>
        <div className={`result-list ${virtual ? "virtual" : ""} ${selectionCount > 1 ? "multi" : ""}`} role="tree" aria-label="Search results" aria-multiselectable="true" aria-busy={searching} tabIndex={0} ref={resultsRef} onScroll={event => setResultScroll(event.currentTarget.scrollTop)}>
          {!visible.length ? <div className="empty"><Icons.search /><strong>{searching ? "Searching bookmarks" : result.error ? "Check the search query" : enabled.length || allItems.length ? "No matches in this scope" : "Choose a browser profile"}</strong><span>{searching ? "Checking the enabled profiles…" : result.error || (enabled.length || allItems.length ? "Try another query, field, folder, or enabled profile." : "Open Profiles & settings to include browser bookmarks, or create a local folder.")}</span></div> : <>
            <div className="list-head" aria-hidden="true"><span className="lh-check"><input ref={selectAllRef} type="checkbox" tabIndex={-1}
              title={`Select all (${mac ? "⌘A" : "Ctrl+A"})`} checked={allListedSelected}
              onChange={() => {
                // A mouse shortcut for Select all; clicking it with everything selected clears the selection.
                setSelection(previous => allListedSelected ? emptySelection : selectAll(previous, visibleIds));
                if (selectedId && visibleIds.includes(selectedId)) focusResult(selectedId); else resultsRef.current?.focus();
              }} /></span><span className="lh-name">Item</span><span className="lh-path">Location</span><span className="lh-count">Bookmarks</span><span className="lh-source">Source</span></div>
            <div className={virtual ? "virtual-space" : "result-rows"} style={virtual ? { height: visible.length * rowHeight } : undefined}>
            {rendered.map((item, offset) => {
              const isFolder = item.kind === "folder";
              const childCount = tree.children.get(item.id)?.length || 0;
              const expanded = !collapsedResults.has(item.id);
              const path = folderPath(item.parentId, folderMap).map(f => f.name).join(" / ");
              const textQueries = options.regex ? [options.refine] : [options.query, options.refine];
              const regexMatch = options.regex ? result.regexHighlights?.get(item.id) : undefined;
              const titleSpans: MatchSpan[] = [...(regexMatch?.name || []), ...(isFolder ? regexMatch?.folder || [] : [])];
              const pathSpans: MatchSpan[] = [];
              if (!isFolder && regexMatch?.folder?.length) {
                const parentName = folderMap.get(item.parentId || "")?.name || "";
                if (parentName) for (const [start, end] of regexMatch.folder) pathSpans.push([path.length - parentName.length + start, path.length - parentName.length + end]);
              }
              const rowStyle = { "--level": item.level - 1, ...(virtual ? { position: "absolute", top: (firstVisible + offset) * rowHeight, left: 0, right: 0, height: rowHeight } : {}) } as React.CSSProperties;
              const included = !selection.ids.has(item.id) && isUnderSelected(selection.ids, tree.parents, item.id);
              return <button type="button" className={`row ${item.kind} ${selection.ids.has(item.id) ? "selected" : ""} ${included ? "included" : ""}`} key={item.id}
                role="treeitem" aria-level={item.level} aria-expanded={isFolder && childCount ? expanded : undefined} aria-selected={selection.ids.has(item.id)}
                data-result-id={item.id} style={rowStyle}
                onContextMenu={event => openContextMenuAt("results", item.id, event)}
                onClick={event => {
                  // The checkbox ticks the row in or out (Shift: a range) without changing anything else.
                  if ((event.target as HTMLElement).closest("[data-result-check]")) selectResult(item.id, event.shiftKey ? "extend" : "toggle");
                  else if (event.shiftKey) selectResult(item.id, "extend");
                  else if (mac ? event.metaKey : event.ctrlKey) selectResult(item.id, "toggle");
                  // The arrow opens or closes the folder and leaves the ticks alone.
                  else if ((event.target as HTMLElement).closest("[data-result-branch]") && isFolder && childCount) {
                    setSelectedId(item.id);
                    setResultCollapsed(item.id, expanded);
                  }
                  else selectResult(item.id);
                  focusResult(item.id);
                }}
                onDoubleClick={event => {
                  // Two quick clicks on the box tick and untick the row; they do not open it.
                  if ((event.target as HTMLElement).closest("[data-result-check]")) return;
                  setSelectedId(item.id); void openItem(item);
                }}>
                <span className="row-check" data-result-check aria-hidden="true" />
                <span className={`branch ${expanded ? "open" : ""} ${childCount ? "" : "leaf"}`} data-result-branch aria-hidden="true"><Icons.chevron /></span>
                <span className="row-icon">{isFolder ? <Icons.folder /> : <Icons.bookmark />}</span>
                <span className="row-title"><Highlight value={item.name} queries={textQueries} spans={titleSpans} /></span>
                {!isFolder && <span className="row-url"><Highlight value={item.url} queries={textQueries} spans={regexMatch?.url} /></span>}
                <span className="row-path">{path ? <Highlight value={path} queries={textQueries} spans={pathSpans} /> : "Top-level folder"}</span>
                <span className="count row-count">{isFolder && showBookmarkCounts ? (() => {
                  // Found of total: bookmarks listed under this folder in the results, out of all it holds.
                  const total = bookmarkCounts.get(item.id) || 0;
                  const found = resultBookmarksUnder(tree.children, item.id).length;
                  const label = found === total ? `${total} bookmarks including subfolders` : `${found} of ${total} bookmarks in these results`;
                  return <span title={label} aria-label={label}>{found === total ? total : `${found} of ${total}`}</span>;
                })() : null}</span>
                <span className="source" title={sourceTitle(item.source.browserId, item.source.profileName)}><BrowserBadge browserId={item.source.browserId} /><span className="source-text">{sourceLabel(item.source.browserId, item.source.profileName)}</span></span>
              </button>;
            })}
            </div>
          </>}
        </div>
      </main>
      {rightSidebarOpen && <div className="resize-handle right-resize" role="separator" aria-label="Resize details sidebar" aria-orientation="vertical" aria-valuemin={sidebarLimits.right.min} aria-valuemax={sidebarLimits.right.max} aria-valuenow={rightSidebarWidth} tabIndex={0} style={{ right: rightSidebarWidth - 4 }} onPointerDown={event => startSidebarResize("right", event)} onPointerMove={moveSidebarResize} onPointerUp={stopSidebarResize} onPointerCancel={stopSidebarResize} onKeyDown={event => sidebarResizeKey("right", event)} />}
      {rightSidebarOpen && <aside className="detail" id="details-sidebar" aria-label="Selected item details"><div className="detail-head">{selected ? `Selected ${selected.kind}` : "Details"}</div>{selected ? <>
        <div className="detail-icon">{selected.kind === "folder" ? <Icons.folder /> : <Icons.bookmark />}</div><h2>{selected.name}</h2>{selected.kind === "bookmark" && <span className="detail-url">{selected.url}</span>}
        <div className="detail-actions"><button type="button" className="btn btn-primary" onClick={() => void openItem(selected)}>{selected.kind === "folder" ? "Open folder" : "Open in default browser"}<Icons.external /></button>{selected.kind === "bookmark" && <button type="button" className="btn" onClick={() => void copyItem(selected)}><Icons.copy />Copy URL</button>}</div>
        {isLocal(selected) && <div className="detail-actions"><button type="button" className="btn" onClick={() => openLocalDialog("edit", selected)}>{selected.kind === "folder" ? "Rename…" : "Edit…"}</button>{selected.kind === "folder" && <button type="button" className="btn" onClick={() => openLocalDialog("newBookmark", selected)}>New bookmark…</button>}<button type="button" className="btn" onClick={() => openLocalDialog("delete", selected)}>Delete…</button></div>}
        <dl className="metadata">
          <div><dt>Source</dt><dd className="meta-source"><BrowserBadge browserId={selected.source.browserId} />{sourceTitle(selected.source.browserId, selected.source.profileName)}{data[selected.source.profileId]?.warning && <span className="stale">Possibly stale snapshot</span>}</dd></div>
          {selected.origin && <div><dt>Copied from</dt><dd>{(browserNames as Record<string, string>)[selected.origin.browserId] ?? selected.origin.browserId} › {selected.origin.profileName}</dd></div>}
          <div><dt>Full folder path</dt><dd><ol className="path">{selectedPath.map(folder => <li key={folder.id}>{folder.name}</li>)}</ol></dd></div>
          <div><dt>Type</dt><dd>{selected.kind === "folder" ? "Folder" : "Bookmark"}</dd></div>
          <div><dt>Date added</dt><dd>{selected.dateAdded != null ? new Date(selected.dateAdded).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) : "Not provided by this browser"}</dd></div>
        </dl>
      </> : <p className="detail-empty">Select a folder or bookmark to see its source and full path.</p>}{isLocal(selected) ? <div className="read-only"><Icons.folder /><span>Kept by Bookmarktivity on this computer, separate from your browsers.</span></div> : <div className="read-only"><Icons.lock /><span>Read only. Bookmarktivity does not change browser bookmark files.</span></div>}</aside>}
      </div>
      <footer className="footer"><span>Enabled profiles only · Read-only browser access</span><div className="shortcuts"><span><span className="key">{labelFor(bindings.results)}</span> Results</span><span><span className="key">← →</span> Folders</span><span><span className="key">Esc Esc</span> Reset</span><span><span className="key">{labelFor(bindings.copy)}</span> Copy</span></div></footer>
    </div>
    {profileMenu && (() => {
      // A profile moves within its browser (Move up/down) or moves its whole browser; Local moves as a block.
      const block = blockOf(profileMenu.id);
      const siblings = profileGroups.map(group => group.id).filter(id => blockOf(id) === block);
      const shown = shownBlocks();
      const isLocalGroup = profileMenu.id === LOCAL_ID;
      const up = isLocalGroup ? null : neighbour(siblings, profileMenu.id, -1), down = isLocalGroup ? null : neighbour(siblings, profileMenu.id, 1);
      const blockUp = block ? neighbour(shown, block, -1) : null, blockDown = block ? neighbour(shown, block, 1) : null;
      const blockName = isLocalGroup || !block ? "" : `${browserNames[block as BrowserId]} `;
      const actions = [
        { id: "profileExpandAll" as const, label: "Expand all", shortcut: labelFor(bindings.expandAll) },
        { id: "profileCollapseAll" as const, label: "Collapse all", shortcut: labelFor(bindings.collapseAll) },
        ...up ? [{ id: "moveUp" as const, label: "Move up", separatorBefore: true }] : [], ...down ? [{ id: "moveDown" as const, label: "Move down", separatorBefore: !up }] : [],
        ...blockUp ? [{ id: "moveBlockUp" as const, label: `Move ${blockName}up`, separatorBefore: true }] : [],
        ...blockDown ? [{ id: "moveBlockDown" as const, label: `Move ${blockName}down`, separatorBefore: !blockUp }] : []
      ];
      const label = profileGroups.find(group => group.id === profileMenu.id)?.label ?? "profile";
      return <ContextMenu label={`Actions for ${label}`} x={profileMenu.x} y={profileMenu.y} actions={actions}
        onAction={action => {
          closeProfileMenu(true);
          if (action === "profileExpandAll" || action === "profileCollapseAll") changeProfileBranch(profileMenu.id, action === "profileCollapseAll");
          if (action === "moveUp" && up) moveGroup(profileMenu.id, up);
          if (action === "moveDown" && down) moveGroup(profileMenu.id, down);
          if (block && action === "moveBlockUp" && blockUp) moveBlock(block, blockUp, shown);
          if (block && action === "moveBlockDown" && blockDown) moveBlock(block, blockDown, shown);
        }}
        onDismiss={() => setProfileMenu(null)} />;
    })()}
    {contextMenu && menuActions.length > 0 && <ContextMenu label={selectionMenu ? contextMenu.surface === "nav" ? `Actions for ${scopedFolders.length} selected folders` : `Actions for ${selectionCount} selected results` : `Actions for ${menuItemFor(contextMenu)?.name || "selected item"}`} x={contextMenu.x} y={contextMenu.y} actions={menuActions} onAction={runMenuAction} onDismiss={() => setContextMenu(null)} />}
    {settingsOpen && <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="settings-title" onPointerDown={event => { if (event.target === event.currentTarget) setSettingsOpen(false); }}><div className="modal">
      <nav className="modal-nav"><h2 id="settings-title">Profiles & settings</h2>
        <div className="settings-tabs" role="tablist" aria-orientation="vertical" aria-label="Settings sections" onKeyDown={event => {
          if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) return;
          event.preventDefault();
          const next = event.key === "Home" ? "profiles" : event.key === "End" ? "shortcuts" : settingsTab === "profiles" ? "shortcuts" : "profiles";
          setSettingsTab(next);
          setCapturingShortcut(null);
          event.currentTarget.querySelector<HTMLElement>(`#settings-tab-${next}`)?.focus();
        }}>
          {settingsTabs.map(({ id, label, Icon }) => <button key={id} id={`settings-tab-${id}`} type="button" role="tab" aria-selected={settingsTab === id} aria-controls={`settings-panel-${id}`} tabIndex={settingsTab === id ? 0 : -1} onClick={() => { setSettingsTab(id); setCapturingShortcut(null); }}><Icon />{label}</button>)}
        </div>
      </nav>
      <div className="modal-body">
        <div className="modal-top"><div><h3>{settingsTab === "profiles" ? "Browser profiles" : "Keyboard shortcuts"}</h3><p>Choose which browser profiles to include and customize keyboard shortcuts. Local folders are always included.</p></div><button type="button" className="icon-btn" aria-label="Close settings" onClick={() => setSettingsOpen(false)}><Icons.close /></button></div>
        {settingsTab === "profiles" && <div id="settings-panel-profiles" role="tabpanel" aria-labelledby="settings-tab-profiles" className="settings-panel" tabIndex={0}>
          {recoveryNotice && <p className="settings-note error" role="alert">{recoveryNotice}</p>}
          <p className="settings-note">Drag browsers and profiles here or in the sidebar to set their order. The sidebar order sets {mac ? "⌘1–⌘9" : "Ctrl 1–9"}.</p>
          {mac && <div className="settings-section fda"><h4><Icons.lock />macOS browser access</h4><p>To discover browser profiles automatically, add Bookmarktivity in System Settings › Privacy &amp; Security › Full Disk Access. After allowing access, return here and choose Find profiles for each browser.</p><button type="button" className="btn" onClick={() => void openFullDiskAccessSettings()} disabled={!inTauri}>Open Full Disk Access settings</button>{fullDiskAccessError && <p className="settings-note error" role="alert">{fullDiskAccessError}</p>}</div>}
          {blocks.map(blockId => {
            // Sections follow the sidebar's block order; each can be dragged by its handle or moved with its buttons.
            const blockUp = neighbour(blocks, blockId, -1), blockDown = neighbour(blocks, blockId, 1);
            const sectionName = blockId === LOCAL_ID ? "Local folders" : browserNames[blockId as BrowserId];
            const head = (title: ReactNode) => <div className="section-head">
              <span className="drag-handle" aria-hidden="true" title="Drag to reorder" draggable><Icons.grip /></span>
              <h4>{title}</h4>
              <span className="profile-move">
                <button type="button" className="icon-btn" aria-label={`Move ${sectionName} up`} title="Move up" disabled={!blockUp} onClick={() => blockUp && moveBlock(blockId, blockUp, blocks)}><Icons.caretUp /></button>
                <button type="button" className="icon-btn" aria-label={`Move ${sectionName} down`} title="Move down" disabled={!blockDown} onClick={() => blockDown && moveBlock(blockId, blockDown, blocks)}><Icons.caret /></button>
              </span>
            </div>;
            const sectionProps = { className: `settings-section${blockId === LOCAL_ID ? " local-section" : ""}${dropClass("blocks", blockId)}`, ...reorderDrag("blocks", blockId, blocks, (a, b) => moveBlock(a, b, blocks)) };
            if (blockId === LOCAL_ID) return <div key={blockId} {...sectionProps}>{head(<><BrowserBadge browserId={localSource.browserId} />Local folders</>)}
              <p>Always included. Move it to set where Local sits in the sidebar.</p></div>;
            const browserId = blockId as BrowserId;
            return <div key={browserId} {...sectionProps}>{head(<><BrowserBadge browserId={browserId} />{browserNames[browserId]} · Profiles</>)}
            <div className="directory-row"><label htmlFor={`${browserId}-dir`}>{browserNames[browserId]} user-data directory</label><div><input id={`${browserId}-dir`} autoCorrect="off" autoCapitalize="off" spellCheck={false} placeholder="Use system default" value={directoryDrafts[browserId]} onChange={event => setDirectoryDrafts(previous => ({ ...previous, [browserId]: event.target.value }))} />{mac && <button type="button" className="btn" onClick={() => void chooseProfileDirectory(browserId)} disabled={!inTauri}>Choose folder…</button>}<button type="button" className="btn" onClick={() => void findProfiles(browserId)} disabled={!inTauri}>Find profiles</button></div><small>{directoryHints[browserId]}</small></div>
            {(() => {
              // This browser's profiles in the user's order; a move swaps them among the places they hold in the full order.
              const ids = order.filter(id => profileMap.get(id)?.browserId === browserId);
              const move = (id: string, targetId: string | null) => {
                const next = targetId ? moveWithinSlots(order, ids, id, targetId) : order;
                if (next !== order) void saveOrder({ profileOrder: next });
              };
              return ids.map(id => profileMap.get(id)!).map(profile => {
                const up = neighbour(ids, profile.id, -1), down = neighbour(ids, profile.id, 1);
                return <div className={`profile-setting-row${dropClass(browserId, profile.id)}`} key={profile.id} {...reorderDrag(browserId, profile.id, ids, move)}>
                  <span className="drag-handle" aria-hidden="true" title="Drag to reorder" draggable><Icons.grip /></span>
                  <label className="profile-setting"><span><strong>{profile.name}</strong><small>{browserNames[browserId]} · {profile.folderId}</small>{errors[profile.id] && <em className="profile-error">{errors[profile.id]}</em>}</span><input type="checkbox" role="switch" checked={prefs.enabledProfileIds.includes(profile.id)} onChange={event => void toggleProfile(profile.id, event.target.checked)} /></label>
                  <span className="profile-move">
                    <button type="button" className="icon-btn" aria-label={`Move ${profile.name} up`} title="Move up" disabled={!up} onClick={() => move(profile.id, up)}><Icons.caretUp /></button>
                    <button type="button" className="icon-btn" aria-label={`Move ${profile.name} down`} title="Move down" disabled={!down} onClick={() => move(profile.id, down)}><Icons.caret /></button>
                  </span>
                </div>;
              });
            })()}
            {discoveryErrors[browserId] && <p className="settings-note error" role="alert">{discoveryErrors[browserId]}</p>}
            {!profiles.some(profile => profile.browserId === browserId) && !discoveryErrors[browserId] && <p className="settings-note">No profiles found. Check the directory and choose Find profiles.</p>}
          </div>;
          })}
        </div>}
        {settingsTab === "shortcuts" && <div id="settings-panel-shortcuts" role="tabpanel" aria-labelledby="settings-tab-shortcuts" className="settings-panel" tabIndex={0}><div className="settings-section">
          {(Object.keys(shortcutNames) as ShortcutAction[]).map(action => <div key={action}>
            <div className="shortcut-line"><span>{shortcutNames[action]}</span><button type="button" ref={capturingShortcut === action ? shortcutCaptureRef : undefined} className={`shortcut-capture ${capturingShortcut === action ? "capturing" : ""}`} onClick={() => { setCapturingShortcut(action); setShortcutDraft(bindings[action]); }}>{capturingShortcut === action ? "Press shortcut…" : labelFor(bindings[action])}</button></div>
            {capturingShortcut === action && <div className="shortcut-editor"><label>Or type a shortcut<input aria-label={`${shortcutNames[action]} shortcut`} autoCorrect="off" value={shortcutDraft} onChange={event => setShortcutDraft(event.target.value)} onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); void applyShortcut(action, shortcutDraft); } }} placeholder={mac ? "Cmd+G" : "Ctrl+G"} /></label><button type="button" className="btn" onClick={() => void applyShortcut(action, shortcutDraft)}>Save</button><button type="button" className="btn" onClick={() => { setCapturingShortcut(null); setShortcutDraft(""); }}>Cancel</button></div>}
          </div>)}
          <div className="shortcut-line"><span>Go to a profile in the sidebar</span><span className="key">{mac ? "⌘ 1–9" : "Ctrl 1–9"}</span></div>
          <div className="shortcut-line"><span>All bookmarks</span><span className="key">{mac ? "⌘ 0" : "Ctrl 0"}</span></div>
          <div className="shortcut-line"><span>Reset filters</span><span className="key">Esc Esc</span></div>
          <div className="shortcut-line"><span>Add or remove a result or folder</span><span className="key">{mac ? "⌘ click" : "Ctrl click"}</span></div>
          <div className="shortcut-line"><span>Select a range</span><span className="key">{"⇧ click · ⇧ ↑ ↓"}</span></div>
          <div className="shortcut-line"><span>Tick or untick the focused result</span><span className="key">Space</span></div>
          <div className="shortcut-line"><span>Move without changing the selection</span><span className="key">{mac ? "⌘ ↑ ↓" : "Ctrl ↑ ↓"}</span></div>
          <div className="shortcut-line"><span>Select all results</span><span className="key">{mac ? "⌘ A" : "Ctrl A"}</span></div>
          <div className="shortcut-line"><span>Open selected item</span><span className="key">Enter</span></div>
          <button type="button" className="inline-button" onClick={() => { void saveShortcuts({}); setCapturingShortcut(null); setShortcutDraft(""); }}>Restore defaults</button>
        </div></div>}
      </div>
    </div></div>}
    {copyFlow.element}
    {confirmState && <ConfirmDialog state={confirmState} onClose={closeConfirm} />}
    {localDialog && <LocalItemDialog key={JSON.stringify(localDialog)} state={localDialog} onSubmit={values => submitLocalDialog(localDialog, values)} onClose={closeLocalDialog} />}
    <Toast message={toast} action={toastAction} />
  </div>;
}
