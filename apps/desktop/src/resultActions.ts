import type { Item } from "@bookmarktivity/core";
import { isLocal } from "./local";

export type MenuSurface = "nav" | "results";
export type MenuActionId = "open" | "copy" | "expandAll" | "collapseAll" | "newFolder" | "newBookmark" | "edit" | "delete" | "copyUrls" | "openAll" | "reveal" | "copyTo" | "moveTo" | "moveUp" | "moveDown" | "moveBlockUp" | "moveBlockDown" | "profileExpandAll" | "profileCollapseAll";
export interface MenuAction { id: MenuActionId; label: string; shortcut?: string; separatorBefore?: boolean }
export interface MenuShortcuts { copy: string; reveal: string; expandAll: string; collapseAll: string; copyTo: string; moveTo: string }

interface ActionDefinition {
  id: MenuActionId;
  surfaces: MenuSurface[];
  appliesTo: (item: Item) => boolean;
  label: (item: Item) => string;
  shortcut?: (keys: MenuShortcuts) => string;
  /** Actions in different groups are separated by a rule. */
  group: "item" | "branch" | "local";
}

const isFolder = (item: Item) => item.kind === "folder";
const isLocalFolder = (item: Item) => isFolder(item) && isLocal(item);

// Add new context-menu actions here. Order is display order; each entry decides where it applies.
const definitions: ActionDefinition[] = [
  { id: "open", group: "item", surfaces: ["results"], appliesTo: () => true, label: item => isFolder(item) ? "Open folder" : "Open in default browser", shortcut: () => "Enter" },
  { id: "copy", group: "item", surfaces: ["results"], appliesTo: () => true, label: item => isFolder(item) ? "Copy path" : "Copy URL", shortcut: keys => keys.copy },
  // A folder shows itself; a bookmark shows the folder it sits in.
  { id: "reveal", group: "item", surfaces: ["results"], appliesTo: item => isFolder(item) || item.parentId !== null, label: () => "Show in sidebar", shortcut: keys => keys.reveal },
  // Copies into a local folder: from results what is listed, from the sidebar whole folders.
  { id: "copyTo", group: "item", surfaces: ["nav", "results"], appliesTo: () => true, label: () => "Copy To…", shortcut: keys => keys.copyTo },
  // Moves within Local only: browser items are read-only.
  { id: "moveTo", group: "item", surfaces: ["nav", "results"], appliesTo: isLocal, label: () => "Move To…", shortcut: keys => keys.moveTo },
  { id: "expandAll", group: "branch", surfaces: ["nav", "results"], appliesTo: isFolder, label: () => "Expand all", shortcut: keys => keys.expandAll },
  { id: "collapseAll", group: "branch", surfaces: ["nav", "results"], appliesTo: isFolder, label: () => "Collapse all", shortcut: keys => keys.collapseAll },
  { id: "newBookmark", group: "local", surfaces: ["nav", "results"], appliesTo: isLocalFolder, label: () => "New bookmark…" },
  { id: "newFolder", group: "local", surfaces: ["nav", "results"], appliesTo: isLocalFolder, label: () => "New folder inside…" },
  { id: "edit", group: "local", surfaces: ["nav", "results"], appliesTo: isLocal, label: item => isFolder(item) ? "Rename…" : "Edit…" },
  { id: "delete", group: "local", surfaces: ["nav", "results"], appliesTo: isLocal, label: () => "Delete…" }
];

export function menuActionsFor(surface: MenuSurface, item: Item, keys: MenuShortcuts): MenuAction[] {
  const actions = definitions.filter(action => action.surfaces.includes(surface) && action.appliesTo(item));
  return actions.map((action, index) => ({
    id: action.id,
    label: action.label(item),
    shortcut: action.shortcut?.(keys),
    separatorBefore: index > 0 && actions[index - 1].group !== action.group
  }));
}

const counted = (count: number, one: string, many: string) => `${count.toLocaleString()} ${count === 1 ? one : many}`;

/** The menu for a multi-selection: actions on every bookmark it stands for (`count` of them). Move To needs every selected item to be local. */
export function selectionMenuActions(count: number, keys: MenuShortcuts, allLocal = false): MenuAction[] {
  const actions: MenuAction[] = [
    { id: "copyUrls", label: count ? `Copy ${counted(count, "URL", "URLs")}` : "Copy URLs", shortcut: keys.copy },
    { id: "openAll", label: count ? `Open ${counted(count, "bookmark", "bookmarks")}` : "Open all" },
    { id: "copyTo", label: "Copy To…", shortcut: keys.copyTo }
  ];
  return allLocal ? [...actions, { id: "moveTo", label: "Move To…", shortcut: keys.moveTo }] : actions;
}
