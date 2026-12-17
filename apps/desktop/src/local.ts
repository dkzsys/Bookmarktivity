import { invoke } from "@tauri-apps/api/core";
import type { Bookmark, ClashChoice, CopyNode, Folder, Item, ProfileData, Source } from "@bookmarktivity/core";
import { inTauri } from "./native";

/** Local folders are one more source, owned by Bookmarktivity rather than a browser. */
export const localSource: Source = { browserId: "bookmarktivity", profileId: "local", profileName: "Local" };
export const LOCAL_ID = localSource.profileId;
export const isLocal = (item: Pick<Item, "source"> | null | undefined) => item?.source.browserId === localSource.browserId;

/** What Undo and Redo would do next, as labels such as "Move 3 items to Research"; null when there is nothing. */
export interface LocalHistory { undo: string | null; redo: string | null }

/** The changed item, if any, every local folder and bookmark after a change, and the undo history. */
/** `recorded`: whether the change can be undone (it altered something). */
export interface LocalChange { id: string | null; data: ProfileData; history: LocalHistory; recorded: boolean }

/** What a copy wrote (merged folders are not counted) and every local folder and bookmark after it. */
export interface LocalCopyResult { copiedBookmarks: number; copiedFolders: number; skipped: number; invalid: number; data: ProfileData; history: LocalHistory; recorded: boolean }
export type LocalCopyCounts = Omit<LocalCopyResult, "data" | "history" | "recorded">;

/** What a move did (items inside a moved folder count; merged folders do not) and every local folder and bookmark after it. */
export interface LocalMoveResult { movedBookmarks: number; movedFolders: number; skipped: number; data: ProfileData; history: LocalHistory; recorded: boolean }
export type LocalMoveCounts = Omit<LocalMoveResult, "data" | "history" | "recorded">;

/** What an undo or redo did: its label, the change's main item if it is there afterwards, and the data and history after it. */
export interface LocalUndoResult { label: string; id: string | null; data: ProfileData; history: LocalHistory }

/** How many changes can be undone, as in the Rust store. */
export const HISTORY_LIMIT = 100;

/** Why the top level of Local takes no bookmarks, as the Rust store says it. */
export const BOOKMARKS_NEED_A_FOLDER = "Bookmarks need a folder.";

export interface LocalApi {
  read(): Promise<ProfileData>;
  createFolder(parentId: string | null, name: string): Promise<LocalChange>;
  addBookmark(parentId: string, name: string, url: string): Promise<LocalChange>;
  rename(id: string, name: string): Promise<LocalChange>;
  updateBookmark(id: string, name: string, url: string): Promise<LocalChange>;
  remove(id: string): Promise<LocalChange>;
  /** Copies `nodes` into `targetId` (the top level when null, folders only) all or nothing; `clashes` says, by top-level index, whether a folder whose name is taken merges (the default) or is kept beside it. */
  copy(targetId: string | null, nodes: CopyNode[], clashes: Record<number, ClashChoice>): Promise<LocalCopyResult>;
  /** Moves local items into `targetId` (the top level when null, folders only) all or nothing, keeping their IDs; `clashes` works as for `copy`. */
  move(targetId: string | null, ids: string[], clashes: Record<number, ClashChoice>): Promise<LocalMoveResult>;
  /** Puts back what the latest change touched; rejects with a message if there is nothing to undo or it can't be undone. */
  undo(): Promise<LocalUndoResult>;
  /** Makes the latest undone change again. */
  redo(): Promise<LocalUndoResult>;
  /** Removes a folder the latest change created (as for a cancelled Copy To) without offering Redo; any other folder is deleted. */
  discard(id: string): Promise<LocalChange>;
}

const tauriApi: LocalApi = {
  read: () => invoke<ProfileData>("local_read"),
  createFolder: (parentId, name) => invoke<LocalChange>("local_create_folder", { parentId, name }),
  addBookmark: (parentId, name, url) => invoke<LocalChange>("local_add", { parentId, name, url }),
  rename: (id, name) => invoke<LocalChange>("local_rename", { id, name }),
  updateBookmark: (id, name, url) => invoke<LocalChange>("local_update", { id, name, url }),
  remove: id => invoke<LocalChange>("local_delete", { id }),
  copy: (targetId, nodes, clashes) => invoke<LocalCopyResult>("local_copy", { targetId, nodes, clashes }),
  move: (targetId, ids, clashes) => invoke<LocalMoveResult>("local_move", { targetId, ids, clashes }),
  undo: () => invoke<LocalUndoResult>("local_undo"),
  redo: () => invoke<LocalUndoResult>("local_redo"),
  discard: id => invoke<LocalChange>("local_discard", { id })
};

/** "1 item", "3 items", as in the Rust store's labels. */
const items = (count: number) => count === 1 ? "1 item" : `${count} items`;

const cleanName = (name: string) => name.trim().split(/\s+/).filter(Boolean).join(" ");

/** Mirrors the Rust host's URL rule: any absolute URL with a scheme and no spaces. */
export function urlProblem(url: string): string | null {
  const value = url.trim();
  const match = /^([A-Za-z][A-Za-z0-9+.-]*):(.*)$/.exec(value);
  if (!match || !match[2].replace(/^\/+/, "")) return "Enter a full address, such as https://example.com.";
  if (/[\s\p{Cc}]/u.test(value)) return "A web address cannot contain spaces.";
  return null;
}

/** Adds https:// to an address typed without a scheme, such as example.com/page. */
export function withScheme(url: string): string {
  const value = url.trim();
  return /^[A-Za-z][A-Za-z0-9+.-]*:/.test(value) && !/^[^:/]+:\d/.test(value) ? value : value ? `https://${value}` : value;
}

/** An in-memory stand-in for the browser preview and tests; nothing is saved. */
export function createMemoryLocalApi(initial: ProfileData = { folders: [], bookmarks: [] }): LocalApi {
  const folders: Folder[] = initial.folders.map(folder => ({ ...folder }));
  const bookmarks: Bookmark[] = initial.bookmarks.map(bookmark => ({ ...bookmark }));
  let next = 1;
  const snapshot = (): ProfileData => ({ folders: folders.map(f => ({ ...f })), bookmarks: bookmarks.map(b => ({ ...b })) });
  const change = (id: string | null) => Promise.resolve({ id, data: snapshot() });
  const fail = (message: string) => Promise.reject(message);
  const find = (id: string): Item | undefined => folders.find(f => f.id === id) || bookmarks.find(b => b.id === id);
  const newId = () => JSON.stringify([LOCAL_ID, "local", `preview-${next++}`]);
  const descendants = (id: string): Set<string> => {
    const ids = new Set([id]);
    let grew = true;
    while (grew) {
      grew = false;
      for (const item of [...folders, ...bookmarks]) if (item.parentId && ids.has(item.parentId) && !ids.has(item.id)) { ids.add(item.id); grew = true; }
    }
    return ids;
  };
  const base = {
    createFolder(parentId: string | null, name: string) {
      const clean = cleanName(name);
      if (!clean) return fail("Enter a folder name.");
      if (parentId && find(parentId)?.kind !== "folder") return fail("This item no longer exists. Re-read to refresh the list.");
      const id = newId();
      folders.push({ kind: "folder", id, parentId, name: clean, source: localSource, dateAdded: Date.now(), dateModified: null });
      return change(id);
    },
    addBookmark(parentId: string, name: string, url: string) {
      const problem = urlProblem(url);
      if (problem) return fail(problem);
      if (find(parentId)?.kind !== "folder") return fail("Bookmarks can only be added to a folder.");
      const id = newId();
      bookmarks.push({ kind: "bookmark", id, parentId, name: cleanName(name) || url.trim(), url: url.trim(), source: localSource, dateAdded: Date.now(), dateModified: null });
      return change(id);
    },
    rename(id: string, name: string) {
      const item = find(id);
      if (!item) return fail("This item no longer exists. Re-read to refresh the list.");
      const clean = cleanName(name);
      if (item.kind === "folder" && !clean) return fail("Enter a folder name.");
      if (item.name === clean) return change(id);
      item.name = clean;
      item.dateModified = Date.now();
      return change(id);
    },
    updateBookmark(id: string, name: string, url: string) {
      const problem = urlProblem(url);
      if (problem) return fail(problem);
      const item = find(id);
      if (item?.kind !== "bookmark") return fail("Only bookmarks have a web address.");
      const nextName = cleanName(name) || url.trim();
      if (item.url === url.trim() && item.name === nextName) return change(id);
      item.url = url.trim();
      item.name = nextName;
      item.dateModified = Date.now();
      return change(id);
    },
    remove(id: string) {
      if (!find(id)) return fail("This item no longer exists. Re-read to refresh the list.");
      const gone = descendants(id);
      for (const list of [folders, bookmarks] as Item[][]) {
        for (let index = list.length - 1; index >= 0; index--) if (gone.has(list[index].id)) list.splice(index, 1);
      }
      return change(null);
    },
    copy(targetId: string | null, nodes: CopyNode[], clashes: Record<number, ClashChoice>) {
      if (targetId === null && nodes.some(node => node.kind === "bookmark")) return fail(BOOKMARKS_NEED_A_FOLDER);
      if (targetId !== null && find(targetId)?.kind !== "folder") return fail("This item no longer exists. Re-read to refresh the list.");
      const counts: LocalCopyCounts = { copiedBookmarks: 0, copiedFolders: 0, skipped: 0, invalid: 0 };
      const added: Item[] = [];
      const key = (name: string) => cleanName(name).toLowerCase();
      const live = () => [...folders, ...added.filter((item): item is Folder => item.kind === "folder")];
      const liveBookmarks = () => [...bookmarks, ...added.filter((item): item is Bookmark => item.kind === "bookmark")];
      const place = (node: CopyNode, parentId: string | null, choice: ClashChoice) => {
        if (node.kind === "bookmark") {
          const url = node.url?.trim() ?? "";
          if (urlProblem(url)) { counts.invalid++; return; }
          if (liveBookmarks().some(b => b.parentId === parentId && b.url === url)) { counts.skipped++; return; }
          added.push({ kind: "bookmark", id: newId(), parentId, name: cleanName(node.name) || url, url, source: localSource, dateAdded: Date.now(), dateModified: null, origin: node.origin ?? null });
          counts.copiedBookmarks++;
          return;
        }
        const name = cleanName(node.name) || "Untitled folder";
        const siblings = live().filter(f => f.parentId === parentId);
        const existing = siblings.find(f => key(f.name) === key(name));
        let id = existing?.id;
        if (!existing || choice === "keepBoth") {
          const taken = new Set(siblings.map(f => key(f.name)));
          let finalName = name;
          for (let n = 2; existing && taken.has(key(finalName)); n++) finalName = `${name} (${n})`;
          id = newId();
          added.push({ kind: "folder", id, parentId, name: finalName, source: localSource, dateAdded: Date.now(), dateModified: null, origin: node.origin ?? null });
          counts.copiedFolders++;
        }
        for (const child of node.children) place(child, id!, "merge");
      };
      nodes.forEach((node, index) => place(node, targetId, clashes[index] ?? "merge"));
      for (const item of added) if (item.kind === "folder") folders.push(item); else bookmarks.push(item);
      return Promise.resolve({ ...counts, data: snapshot() });
    },
    move(targetId: string | null, ids: string[], clashes: Record<number, ClashChoice>) {
      if (targetId !== null && find(targetId)?.kind !== "folder") return fail("This item no longer exists. Re-read to refresh the list.");
      const above = new Set<string>();
      for (let id: string | null = targetId; id && !above.has(id); id = find(id)?.parentId ?? null) above.add(id);
      for (const id of ids) {
        if (!find(id)) return fail("This item no longer exists. Re-read to refresh the list.");
        if (above.has(id)) return fail("A folder can't move into itself or a folder inside it.");
        if (targetId === null && find(id)?.kind === "bookmark") return fail(BOOKMARKS_NEED_A_FOLDER);
      }
      const counts: LocalMoveCounts = { movedBookmarks: 0, movedFolders: 0, skipped: 0 };
      const key = (name: string) => cleanName(name).toLowerCase();
      const toEnd = (item: Item, parentId: string | null) => {
        const list = (item.kind === "folder" ? folders : bookmarks) as Item[];
        list.splice(list.indexOf(item), 1);
        list.push(item);
        item.parentId = parentId;
        item.dateModified = Date.now();
      };
      const moveBookmark = (item: Bookmark, parentId: string | null) => {
        if (bookmarks.some(b => b !== item && b.parentId === parentId && b.url === item.url)) { counts.skipped++; return; }
        toEnd(item, parentId);
        counts.movedBookmarks++;
      };
      const moveSubtree = (item: Folder, parentId: string | null) => {
        toEnd(item, parentId);
        const inside = descendants(item.id);
        counts.movedFolders += folders.filter(f => inside.has(f.id)).length;
        counts.movedBookmarks += bookmarks.filter(b => inside.has(b.id)).length;
      };
      const merge = (source: Folder, into: string) => {
        for (const child of [...folders, ...bookmarks].filter(item => item.parentId === source.id)) {
          if (child.kind === "bookmark") { moveBookmark(child, into); continue; }
          const same = folders.find(f => f !== child && f.parentId === into && key(f.name) === key(child.name));
          if (same) merge(child, same.id); else moveSubtree(child, into);
        }
        if (![...folders, ...bookmarks].some(item => item.parentId === source.id)) folders.splice(folders.indexOf(source), 1);
      };
      ids.forEach((id, index) => {
        const item = find(id)!;
        if (item.parentId === targetId) { counts.skipped++; return; }
        if (item.kind === "bookmark") { moveBookmark(item, targetId); return; }
        const siblings = folders.filter(f => f.parentId === targetId);
        const existing = siblings.find(f => key(f.name) === key(item.name));
        if (existing && (clashes[index] ?? "merge") === "merge") { merge(item, existing.id); return; }
        if (existing) {
          const taken = new Set(siblings.map(f => key(f.name)));
          let n = 2;
          while (taken.has(key(`${item.name} (${n})`))) n++;
          item.name = `${item.name} (${n})`;
        }
        moveSubtree(item, targetId);
      });
      return Promise.resolve({ ...counts, data: snapshot() });
    }
  };

  // Undo history as whole snapshots: a stand-in for the Rust store's row journal, with the same labels and rules.
  // Unlike the Rust store, deletes here remove items rather than hiding them, so whether an undone folder delete
  // keeps an earlier-deleted item hidden is covered by the Rust tests only.
  interface Step { label: string; main: string | null; before: ProfileData; after: ProfileData }
  const undoStack: Step[] = [];
  const redoStack: Step[] = [];
  const history = (): LocalHistory => ({ undo: undoStack.at(-1)?.label ?? null, redo: redoStack.at(-1)?.label ?? null });
  const restore = (data: ProfileData) => {
    folders.splice(0, folders.length, ...data.folders.map(folder => ({ ...folder })));
    bookmarks.splice(0, bookmarks.length, ...data.bookmarks.map(bookmark => ({ ...bookmark })));
  };
  const named = (data: ProfileData, id: string): Item | undefined => [...data.folders, ...data.bookmarks].find(item => item.id === id);
  const tracked = <A extends unknown[], R extends { data: ProfileData }>(
    run: (...args: A) => Promise<R>,
    describe: (before: ProfileData, result: R, ...args: A) => [label: string, main: string | null]
  ) => async (...args: A): Promise<R & { history: LocalHistory; recorded: boolean }> => {
    const before = snapshot();
    const result = await run(...args);
    const after = snapshot();
    const recorded = JSON.stringify(after) !== JSON.stringify(before);
    if (recorded) {
      const [label, main] = describe(before, result, ...args);
      undoStack.push({ label, main, before, after });
      if (undoStack.length > HISTORY_LIMIT) undoStack.shift();
      redoStack.length = 0;
    }
    return { ...result, data: after, history: history(), recorded };
  };
  const step = (redo: boolean): Promise<LocalUndoResult> => {
    const from = redo ? redoStack : undoStack;
    const done = from.pop();
    if (!done) return fail(`Nothing to ${redo ? "redo" : "undo"}.`);
    restore(redo ? done.after : done.before);
    (redo ? undoStack : redoStack).push(done);
    const id = done.main && find(done.main) ? done.main : null;
    return Promise.resolve({ label: done.label, id, data: snapshot(), history: history() });
  };
  const remove = tracked(base.remove, (before, _result, id) => {
    const item = named(before, id)!;
    return [`Delete ${item.kind} “${item.name}”`, id];
  });
  const targetName = (data: ProfileData, id: string | null) => id === null ? "Local" : named(data, id)?.name ?? "";

  return {
    read: () => Promise.resolve(snapshot()),
    createFolder: tracked(base.createFolder, (_before, result) => [`Create folder “${named(result.data, result.id!)!.name}”`, result.id]),
    addBookmark: tracked(base.addBookmark, (_before, result) => [`Add bookmark “${named(result.data, result.id!)!.name}”`, result.id]),
    rename: tracked(base.rename, (before, _result, id) => [`Rename “${named(before, id)!.name}”`, id]),
    updateBookmark: tracked(base.updateBookmark, (before, _result, id) => [`Edit bookmark “${named(before, id)!.name}”`, id]),
    remove,
    copy: tracked(base.copy, (before, _result, targetId, nodes) => [`Copy ${items(nodes.length)} to ${targetName(before, targetId)}`, null]),
    move: tracked(base.move, (before, _result, targetId, ids) => [`Move ${items(ids.length)} to ${targetName(before, targetId)}`, ids[0] ?? null]),
    undo: () => step(false),
    redo: () => step(true),
    discard(id) {
      const top = undoStack.at(-1);
      if (!top || top.main !== id || named(top.before, id)) return remove(id);
      restore(top.before);
      undoStack.pop();
      return Promise.resolve({ id: null, data: snapshot(), history: history(), recorded: false });
    }
  };
}

export const localApi: LocalApi = inTauri ? tauriApi : createMemoryLocalApi();
