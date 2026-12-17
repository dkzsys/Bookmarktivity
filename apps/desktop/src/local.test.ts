import { describe, expect, it } from "vitest";
import type { CopyNode } from "@bookmarktivity/core";
import { sampleData } from "./sample";
import { createMemoryLocalApi, urlProblem, withScheme } from "./local";
import { menuActionsFor } from "./resultActions";

describe("local folder addresses", () => {
  it("accepts absolute URLs and rejects the rest, as the Rust store does", () => {
    for (const url of ["https://example.com", "http://x.test/a?b=c", "file:///tmp/a", "mailto:someone@example.com"]) expect(urlProblem(url)).toBeNull();
    for (const url of ["", "example.com", "https://", "https://exa mple.com", "1http://x"]) expect(urlProblem(url)).not.toBeNull();
  });

  it("adds https:// only when no scheme was typed", () => {
    expect(withScheme("example.com/page")).toBe("https://example.com/page");
    expect(withScheme("localhost:3000")).toBe("https://localhost:3000");
    expect(withScheme(" http://example.com ")).toBe("http://example.com");
    expect(withScheme("mailto:someone@example.com")).toBe("mailto:someone@example.com");
    expect(withScheme("")).toBe("");
  });
});

describe("in-memory local store", () => {
  it("deletes a folder with everything inside it", async () => {
    const api = createMemoryLocalApi();
    const outer = (await api.createFolder(null, "Outer")).id!;
    const inner = (await api.createFolder(outer, "Inner")).id!;
    await api.addBookmark(inner, "Deep", "https://deep.test");
    const keep = (await api.createFolder(null, "Keep")).id!;
    await api.addBookmark(keep, "", "https://keep.test");
    const { data } = await api.remove(outer);
    expect(data.folders.map(folder => folder.name)).toEqual(["Keep"]);
    expect(data.bookmarks.map(bookmark => bookmark.name)).toEqual(["https://keep.test"]);
  });

  it("refuses bookmarks outside a folder", async () => {
    const api = createMemoryLocalApi();
    await expect(api.addBookmark("missing", "x", "https://x.test")).rejects.toMatch(/folder/);
  });
});

describe("context menu", () => {
  const keys = { copy: "⌘ C", reveal: "⌘ L", expandAll: "⌘ E", collapseAll: "⌘ ⇧ E", copyTo: "⌘ ⇧ C", moveTo: "⌘ ⇧ M" };

  it("adds local actions in their own group for local folders", async () => {
    const api = createMemoryLocalApi();
    const { data } = await api.createFolder(null, "Mine");
    const actions = menuActionsFor("nav", data.folders[0], keys);
    expect(actions.map(action => action.id)).toEqual(["copyTo", "moveTo", "expandAll", "collapseAll", "newBookmark", "newFolder", "edit", "delete"]);
    expect(actions.filter(action => action.separatorBefore).map(action => action.id)).toEqual(["expandAll", "newBookmark"]);
    expect(actions[0]).toMatchObject({ label: "Copy To…", shortcut: "⌘ ⇧ C" });
    expect(actions[1]).toMatchObject({ label: "Move To…", shortcut: "⌘ ⇧ M" });
  });

  it("offers Edit and Delete for local bookmarks and nothing new for browser items", async () => {
    const api = createMemoryLocalApi();
    const folder = (await api.createFolder(null, "Mine")).id!;
    const { data } = await api.addBookmark(folder, "Site", "https://site.test");
    expect(menuActionsFor("results", data.bookmarks[0], keys).map(action => action.label)).toEqual(["Open in default browser", "Copy URL", "Show in sidebar", "Copy To…", "Move To…", "Edit…", "Delete…"]);
    const browserBookmark = sampleData["sample-personal"].bookmarks[0];
    expect(menuActionsFor("results", browserBookmark, keys).map(action => action.id)).toEqual(["open", "copy", "reveal", "copyTo"]);
  });
});

describe("in-memory local copy", () => {
  const folderNode = (name: string, children: CopyNode[] = []): CopyNode => ({ kind: "folder", name, children });
  const bookmarkNode = (name: string, url: string): CopyNode => ({ kind: "bookmark", name, url, origin: { browserId: "chrome", profileId: "p1", profileName: "Work", id: name }, children: [] });
  const childNames = (data: { folders: { parentId: string | null; name: string }[]; bookmarks: { parentId: string | null; name: string }[] }, parent: string) => ({
    folders: data.folders.filter(f => f.parentId === parent).map(f => f.name),
    bookmarks: data.bookmarks.filter(b => b.parentId === parent).map(b => b.name)
  });

  it("merges same-named folders, skips duplicates and counts invalid addresses", async () => {
    const api = createMemoryLocalApi();
    const target = (await api.createFolder(null, "Target")).id!;
    const rust = (await api.createFolder(target, "Rust")).id!;
    await api.addBookmark(rust, "A", "https://a.test");
    const result = await api.copy(target, [folderNode("rust", [bookmarkNode("A", "https://a.test"), bookmarkNode("B", "https://b.test"), bookmarkNode("Bad", "not a url")])], {});
    expect(result).toMatchObject({ copiedBookmarks: 1, copiedFolders: 0, skipped: 1, invalid: 1 });
    expect(childNames(result.data, target).folders).toEqual(["Rust"]);
    expect(childNames(result.data, rust).bookmarks).toEqual(["A", "B"]);
    expect(result.data.bookmarks.find(b => b.name === "B")?.origin?.profileName).toBe("Work");
  });

  it("keeps both with the next free number, also for a name repeated in the copy", async () => {
    const api = createMemoryLocalApi();
    const target = (await api.createFolder(null, "Target")).id!;
    await api.createFolder(target, "Rust");
    const result = await api.copy(target, [folderNode("Rust"), folderNode("RUST")], { 0: "keepBoth", 1: "keepBoth" });
    expect(childNames(result.data, target).folders).toEqual(["Rust", "Rust (2)", "RUST (3)"]);
    expect(result.copiedFolders).toBe(2);
  });

  it("refuses a target that no longer exists and writes nothing", async () => {
    const api = createMemoryLocalApi();
    const target = (await api.createFolder(null, "Target")).id!;
    await api.remove(target);
    await expect(api.copy(target, [bookmarkNode("A", "https://a.test")], {})).rejects.toBeTruthy();
    expect((await api.read()).bookmarks).toHaveLength(0);
  });
});

describe("in-memory local move", () => {
  const childNames = (data: { folders: { parentId: string | null; name: string }[]; bookmarks: { parentId: string | null; name: string }[] }, parent: string) => ({
    folders: data.folders.filter(f => f.parentId === parent).map(f => f.name),
    bookmarks: data.bookmarks.filter(b => b.parentId === parent).map(b => b.name)
  });

  it("follows the store's rules: merge, duplicates stay, emptied folders go", async () => {
    const api = createMemoryLocalApi();
    const target = (await api.createFolder(null, "Target")).id!;
    const existing = (await api.createFolder(target, "Rust")).id!;
    await api.addBookmark(existing, "Have", "https://a.test");
    const moving = (await api.createFolder(null, "rust")).id!;
    await api.addBookmark(moving, "New", "https://b.test");
    const dupSource = (await api.createFolder(null, "Loose")).id!;
    const dup = (await api.addBookmark(dupSource, "Dup", "https://a.test")).id!;
    const result = await api.move(target, [moving], {});
    expect(result).toMatchObject({ movedBookmarks: 1, movedFolders: 0, skipped: 0 });
    expect(childNames(result.data, existing).bookmarks).toEqual(["Have", "New"]);
    expect(result.data.folders.some(f => f.id === moving)).toBe(false);
    expect(await api.move(existing, [dup], {})).toMatchObject({ skipped: 1 });
  });

  it("keeps both by renaming, and refuses a move into the folder itself", async () => {
    const api = createMemoryLocalApi();
    const target = (await api.createFolder(null, "Target")).id!;
    await api.createFolder(target, "Rust");
    const moving = (await api.createFolder(null, "Rust")).id!;
    const inner = (await api.createFolder(moving, "Inner")).id!;
    await expect(api.move(inner, [moving], {})).rejects.toMatch("into itself");
    const result = await api.move(target, [moving], { 0: "keepBoth" });
    expect(result).toMatchObject({ movedFolders: 2 });
    expect(childNames(result.data, target).folders).toEqual(["Rust", "Rust (2)"]);
  });
});

describe("in-memory local undo", () => {
  const folderNamed = (data: { folders: { id: string; name: string }[] }, name: string) => data.folders.find(folder => folder.name === name);

  it("undo and redo walk back and forth through changes", async () => {
    const api = createMemoryLocalApi();
    const created = await api.createFolder(null, "A");
    expect(created.history).toEqual({ undo: "Create folder “A”", redo: null });
    await api.rename(created.id!, "B");
    const undone = await api.undo();
    expect(undone.label).toBe("Rename “A”");
    expect(undone.id).toBe(created.id);
    expect(folderNamed(undone.data, "A")).toBeTruthy();
    expect(undone.history).toEqual({ undo: "Create folder “A”", redo: "Rename “A”" });
    const redone = await api.redo();
    expect(folderNamed(redone.data, "B")).toBeTruthy();
    expect(redone.history).toEqual({ undo: "Rename “A”", redo: null });
  });

  it("names each change as the Rust store does", async () => {
    const api = createMemoryLocalApi();
    const target = (await api.createFolder(null, "Research")).id!;
    const docs = await api.addBookmark(target, "Docs", "https://docs.test");
    expect(docs.history.undo).toBe("Add bookmark “Docs”");
    expect((await api.updateBookmark(docs.id!, "Doc", "https://docs.test")).history.undo).toBe("Edit bookmark “Docs”");
    const copy: CopyNode[] = [{ kind: "bookmark", name: "A", url: "https://a.test", children: [] }, { kind: "folder", name: "F", children: [] }];
    expect((await api.copy(target, copy, {})).history.undo).toBe("Copy 2 items to Research");
    const loose = (await api.createFolder(null, "Loose")).id!;
    expect((await api.move(target, [loose], {})).history.undo).toBe("Move 1 item to Research");
    expect((await api.remove(docs.id!)).history.undo).toBe("Delete bookmark “Doc”");
    expect((await api.remove(target)).history.undo).toBe("Delete folder “Research”");
  });

  it("a new change clears redo", async () => {
    const api = createMemoryLocalApi();
    await api.createFolder(null, "A");
    await api.undo();
    expect((await api.createFolder(null, "B")).history.redo).toBeNull();
    await expect(api.redo()).rejects.toBe("Nothing to redo.");
  });

  it("copy that skips everything leaves history unchanged", async () => {
    const api = createMemoryLocalApi();
    const target = (await api.createFolder(null, "T")).id!;
    const added = await api.addBookmark(target, "A", "https://a.test");
    const result = await api.copy(target, [{ kind: "bookmark", name: "A", url: "https://a.test", children: [] }], {});
    expect(result.skipped).toBe(1);
    expect(result.history).toEqual(added.history);
  });

  it("discard drops a just-created folder without redo", async () => {
    const api = createMemoryLocalApi();
    const created = await api.createFolder(null, "X");
    const discarded = await api.discard(created.id!);
    expect(discarded.data.folders).toEqual([]);
    expect(discarded.history).toEqual({ undo: null, redo: null });
  });

  it("discard of an older folder is a delete", async () => {
    const api = createMemoryLocalApi();
    const x = (await api.createFolder(null, "X")).id!;
    await api.createFolder(null, "Y");
    expect((await api.discard(x)).history.undo).toBe("Delete folder “X”");
  });

  it("saving without a change records nothing and keeps redo", async () => {
    const api = createMemoryLocalApi();
    const folder = (await api.createFolder(null, "A")).id!;
    const docs = (await api.addBookmark(folder, "Docs", "https://docs.test")).id!;
    await api.rename(folder, "B");
    await api.undo();
    const renamed = await api.rename(folder, " A ");
    expect(renamed.recorded).toBe(false);
    expect((await api.updateBookmark(docs, "Docs", "https://docs.test")).history).toEqual(renamed.history);
    expect(renamed.history.redo).toBe("Rename “A”");
  });

  it("undo with nothing to undo rejects", async () => {
    await expect(createMemoryLocalApi().undo()).rejects.toBe("Nothing to undo.");
  });

  it("keeps the newest hundred steps", async () => {
    const api = createMemoryLocalApi();
    for (let index = 0; index <= 100; index++) await api.createFolder(null, `F${index}`);
    for (let index = 0; index < 100; index++) await api.undo();
    await expect(api.undo()).rejects.toBe("Nothing to undo.");
    expect((await api.read()).folders.map(folder => folder.name)).toEqual(["F0"]);
  });
});

describe("in-memory local copy and move to the top level", () => {
  const folderNode = (name: string, children: CopyNode[] = []): CopyNode => ({ kind: "folder", name, children });
  const bookmarkNode = (name: string, url: string): CopyNode => ({ kind: "bookmark", name, url, children: [] });
  const topLevel = (data: { folders: { parentId: string | null; name: string }[] }) => data.folders.filter(f => f.parentId === null).map(f => f.name);

  it("copies folders to the top level, keeping both when asked, under the label Local", async () => {
    const api = createMemoryLocalApi();
    await api.createFolder(null, "Rust");
    const result = await api.copy(null, [folderNode("rust", [bookmarkNode("A", "https://a.test")])], { 0: "keepBoth" });
    expect(result).toMatchObject({ copiedFolders: 1, copiedBookmarks: 1 });
    expect(topLevel(result.data)).toEqual(["Rust", "rust (2)"]);
    expect(result.history.undo).toBe("Copy 1 item to Local");
  });

  it("refuses bookmarks at the top level and writes nothing", async () => {
    const api = createMemoryLocalApi();
    await expect(api.copy(null, [folderNode("Rust"), bookmarkNode("A", "https://a.test")], {})).rejects.toBe("Bookmarks need a folder.");
    const inside = (await api.createFolder(null, "Box")).id!;
    const bookmark = (await api.addBookmark(inside, "A", "https://a.test")).id!;
    await expect(api.move(null, [bookmark], {})).rejects.toBe("Bookmarks need a folder.");
    expect((await api.read()).folders.map(f => f.name)).toEqual(["Box"]);
  });

  it("moves a nested folder up, skipping one already at the top", async () => {
    const api = createMemoryLocalApi();
    const outer = (await api.createFolder(null, "Outer")).id!;
    const rust = (await api.createFolder(outer, "Rust")).id!;
    await api.addBookmark(rust, "A", "https://a.test");
    const result = await api.move(null, [outer, rust], {});
    expect(result).toMatchObject({ movedFolders: 1, movedBookmarks: 1, skipped: 1 });
    expect(topLevel(result.data)).toEqual(["Outer", "Rust"]);
    expect(result.history.undo).toBe("Move 2 items to Local");
  });
});
