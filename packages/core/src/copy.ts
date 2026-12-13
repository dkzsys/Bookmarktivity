import type { Folder, Item, Origin } from "./index";

/** Items Bookmarktivity owns carry this browser ID; everything else was read from a browser. */
const LOCAL_BROWSER_ID = "bookmarktivity";
/** The name the store gives a copied folder that has none; used here too so clashes with it are asked about. */
const UNTITLED_FOLDER = "Untitled folder";

/** One folder or bookmark to copy into a local folder, in the shape the store's copy command reads. */
export interface CopyNode {
  kind: "folder" | "bookmark";
  name: string;
  url?: string;
  origin?: Origin | null;
  children: CopyNode[];
}

/** What to do with a copied top-level folder whose name is already taken in the target. */
export type ClashChoice = "merge" | "keepBoth";

/** A copied top-level folder (by its index in the copy) whose name is already taken. */
export interface Clash { index: number; name: string }

/** A local folder the picker offers, named by its full path. */
export interface FolderOption { id: string; path: string }

/** The selected items to copy, in order, without any that sit under another selected folder (it brings them). */
export function copyRoots(selected: readonly Item[], parents: ReadonlyMap<string, string | null>): Item[] {
  const folderIds = new Set(selected.filter(item => item.kind === "folder").map(item => item.id));
  const underSelected = (item: Item) => {
    const seen = new Set<string>();
    for (let parent = parents.get(item.id); parent && !seen.has(parent); parent = parents.get(parent)) {
      if (folderIds.has(parent)) return true;
      seen.add(parent);
    }
    return false;
  };
  const seen = new Set<string>();
  return selected.filter(item => !seen.has(item.id) && (seen.add(item.id), !underSelected(item)));
}

function originOf(item: Item): Origin | null {
  if (item.source.browserId === LOCAL_BROWSER_ID) return item.origin ?? null;
  const { browserId, profileId, profileName } = item.source;
  return { browserId, profileId, profileName, id: item.id };
}

/**
 * The copy of each root and everything `children` lists under it: the results tree copies what a
 * search lists, the full tree copies whole folders.
 */
export function copyTree(roots: readonly Item[], children: ReadonlyMap<string, readonly Item[]>): CopyNode[] {
  const build = (item: Item, path: ReadonlySet<string>): CopyNode => {
    if (item.kind === "bookmark") return { kind: "bookmark", name: item.name, url: item.url, origin: originOf(item), children: [] };
    const inside = new Set(path).add(item.id);
    const kids = (children.get(item.id) || []).filter(child => !inside.has(child.id));
    return { kind: "folder", name: item.name.trim() ? item.name : UNTITLED_FOLDER, origin: originOf(item), children: kids.map(child => build(child, inside)) };
  };
  return roots.map(root => build(root, new Set()));
}

const nameKey = (name: string) => name.trim().split(/\s+/).filter(Boolean).join(" ").toLowerCase();

/** Top-level folders in `nodes` whose name, ignoring case and spacing, is taken in the target or by an earlier folder in the copy. */
export function findClashes(nodes: readonly CopyNode[], targetChildren: readonly Item[]): Clash[] {
  const taken = new Set(targetChildren.filter(item => item.kind === "folder").map(item => nameKey(item.name)));
  const clashes: Clash[] = [];
  nodes.forEach((node, index) => {
    if (node.kind !== "folder") return;
    const key = nameKey(node.name);
    if (taken.has(key)) clashes.push({ index, name: node.name });
    taken.add(key);
  });
  return clashes;
}

/**
 * Every local folder as "Parent / Child" in tree order, leaving out `exclude` and everything inside
 * it, and `hide` alone (the folders inside it stay). The last used folder, if still offered, comes first.
 */
export function copyTargets(localFolders: readonly Folder[], options: { exclude?: ReadonlySet<string>; hide?: ReadonlySet<string>; lastUsed?: string | null }): FolderOption[] {
  const ids = new Set(localFolders.map(folder => folder.id));
  const byParent = new Map<string, Folder[]>();
  for (const folder of localFolders) {
    const key = folder.parentId && ids.has(folder.parentId) ? folder.parentId : "";
    byParent.set(key, [...(byParent.get(key) || []), folder]);
  }
  const listed: FolderOption[] = [];
  const walk = (key: string, prefix: string) => {
    for (const folder of byParent.get(key) || []) {
      if (options.exclude?.has(folder.id)) continue;
      const path = prefix ? `${prefix} / ${folder.name}` : folder.name;
      if (!options.hide?.has(folder.id)) listed.push({ id: folder.id, path });
      walk(folder.id, path);
    }
  };
  walk("", "");
  const last = listed.find(option => option.id === options.lastUsed);
  return last ? [last, ...listed.filter(option => option !== last)] : listed;
}
