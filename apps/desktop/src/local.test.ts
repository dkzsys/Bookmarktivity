import { describe, expect, it } from "vitest";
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
  const keys = { copy: "⌘ C", reveal: "⌘ L", expandAll: "⌘ E", collapseAll: "⌘ ⇧ E" };

  it("adds local actions in their own group for local folders", async () => {
    const api = createMemoryLocalApi();
    const { data } = await api.createFolder(null, "Mine");
    const actions = menuActionsFor("nav", data.folders[0], keys);
    expect(actions.map(action => action.id)).toEqual(["expandAll", "collapseAll", "newBookmark", "newFolder", "edit", "delete"]);
    expect(actions.filter(action => action.separatorBefore).map(action => action.id)).toEqual(["newBookmark"]);
  });

  it("offers Edit and Delete for local bookmarks and nothing new for browser items", async () => {
    const api = createMemoryLocalApi();
    const folder = (await api.createFolder(null, "Mine")).id!;
    const { data } = await api.addBookmark(folder, "Site", "https://site.test");
    expect(menuActionsFor("results", data.bookmarks[0], keys).map(action => action.label)).toEqual(["Open in default browser", "Copy URL", "Show in sidebar", "Edit…", "Delete…"]);
    const browserBookmark = sampleData["sample-personal"].bookmarks[0];
    expect(menuActionsFor("results", browserBookmark, keys).map(action => action.id)).toEqual(["open", "copy", "reveal"]);
  });
});
