import { invoke } from "@tauri-apps/api/core";
import type { Bookmark, Folder, Item, ProfileData, Source } from "@bookmarktivity/core";
import { inTauri } from "./native";

/** Local folders are one more source, owned by Bookmarktivity rather than a browser. */
export const localSource: Source = { browserId: "bookmarktivity", profileId: "local", profileName: "Local" };
export const LOCAL_ID = localSource.profileId;
export const isLocal = (item: Pick<Item, "source"> | null | undefined) => item?.source.browserId === localSource.browserId;

/** The changed item, if any, and every local folder and bookmark after a change. */
export interface LocalChange { id: string | null; data: ProfileData }

export interface LocalApi {
  read(): Promise<ProfileData>;
  createFolder(parentId: string | null, name: string): Promise<LocalChange>;
  addBookmark(parentId: string, name: string, url: string): Promise<LocalChange>;
  rename(id: string, name: string): Promise<LocalChange>;
  updateBookmark(id: string, name: string, url: string): Promise<LocalChange>;
  remove(id: string): Promise<LocalChange>;
}

const tauriApi: LocalApi = {
  read: () => invoke<ProfileData>("local_read"),
  createFolder: (parentId, name) => invoke<LocalChange>("local_create_folder", { parentId, name }),
  addBookmark: (parentId, name, url) => invoke<LocalChange>("local_add", { parentId, name, url }),
  rename: (id, name) => invoke<LocalChange>("local_rename", { id, name }),
  updateBookmark: (id, name, url) => invoke<LocalChange>("local_update", { id, name, url }),
  remove: id => invoke<LocalChange>("local_delete", { id })
};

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
  const change = (id: string | null): Promise<LocalChange> => Promise.resolve({ id, data: snapshot() });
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
  return {
    read: () => Promise.resolve(snapshot()),
    createFolder(parentId, name) {
      const clean = cleanName(name);
      if (!clean) return fail("Enter a folder name.");
      if (parentId && find(parentId)?.kind !== "folder") return fail("This item no longer exists. Re-read to refresh the list.");
      const id = newId();
      folders.push({ kind: "folder", id, parentId, name: clean, source: localSource, dateAdded: Date.now(), dateModified: null });
      return change(id);
    },
    addBookmark(parentId, name, url) {
      const problem = urlProblem(url);
      if (problem) return fail(problem);
      if (find(parentId)?.kind !== "folder") return fail("Bookmarks can only be added to a folder.");
      const id = newId();
      bookmarks.push({ kind: "bookmark", id, parentId, name: cleanName(name) || url.trim(), url: url.trim(), source: localSource, dateAdded: Date.now(), dateModified: null });
      return change(id);
    },
    rename(id, name) {
      const item = find(id);
      if (!item) return fail("This item no longer exists. Re-read to refresh the list.");
      const clean = cleanName(name);
      if (item.kind === "folder" && !clean) return fail("Enter a folder name.");
      item.name = clean;
      item.dateModified = Date.now();
      return change(id);
    },
    updateBookmark(id, name, url) {
      const problem = urlProblem(url);
      if (problem) return fail(problem);
      const item = find(id);
      if (item?.kind !== "bookmark") return fail("Only bookmarks have a web address.");
      item.url = url.trim();
      item.name = cleanName(name) || item.url;
      item.dateModified = Date.now();
      return change(id);
    },
    remove(id) {
      if (!find(id)) return fail("This item no longer exists. Re-read to refresh the list.");
      const gone = descendants(id);
      for (const list of [folders, bookmarks] as Item[][]) {
        for (let index = list.length - 1; index >= 0; index--) if (gone.has(list[index].id)) list.splice(index, 1);
      }
      return change(null);
    }
  };
}

export const localApi: LocalApi = inTauri ? tauriApi : createMemoryLocalApi();
