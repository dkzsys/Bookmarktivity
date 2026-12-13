import { describe, expect, it } from "vitest";
import { copyRoots, copyTargets, copyTree, findClashes, type CopyNode } from "./copy";
import { arrangeTree, type Folder, type Item } from "./index";

const chrome = { browserId: "chrome", profileId: "p1", profileName: "Work" };
const local = { browserId: "bookmarktivity", profileId: "local", profileName: "Local" };
const folder = (id: string, parentId: string | null, source = chrome, name = id): Folder => ({ kind: "folder", id, parentId, name, source });
const bookmark = (id: string, parentId: string, source = chrome): Item => ({ kind: "bookmark", id, parentId, name: id, url: `https://example.com/${id}`, source });
const names = (nodes: CopyNode[]): unknown => nodes.map(node => node.kind === "folder" ? { [node.name]: names(node.children) } : node.name);

describe("copyRoots", () => {
  it("drops items under a selected folder and keeps the order", () => {
    const items = [folder("F", null), bookmark("b", "F"), folder("G", null), bookmark("c", "G")];
    const { parents } = arrangeTree(items, new Set());
    expect(copyRoots([items[0], items[1], items[3]], parents).map(item => item.id)).toEqual(["F", "c"]);
  });

  it("drops an item nested deeper under a selected folder", () => {
    const items = [folder("F", null), folder("S", "F"), bookmark("b", "S")];
    const { parents } = arrangeTree(items, new Set());
    expect(copyRoots([items[2], items[0]], parents).map(item => item.id)).toEqual(["F"]);
  });
});

describe("copyTree", () => {
  it("copies only what the children map lists", () => {
    const all = [folder("F", null), bookmark("a", "F"), bookmark("b", "F"), bookmark("c", "F")];
    const listed = [all[0], all[1], all[3]];
    const { children } = arrangeTree(listed, new Set());
    expect(names(copyTree([all[0]], children))).toEqual([{ F: ["a", "c"] }]);
  });

  it("keeps subfolders only where listed items sit under them", () => {
    const listed = [folder("F", null), folder("S", "F"), bookmark("a", "S"), bookmark("b", "F")];
    const { children } = arrangeTree(listed, new Set());
    expect(names(copyTree([listed[0]], children))).toEqual([{ F: [{ S: ["a"] }, "b"] }]);
  });

  it("keeps an empty listed folder", () => {
    const { children } = arrangeTree([folder("F", null)], new Set());
    expect(copyTree([folder("F", null)], children)).toEqual([{ kind: "folder", name: "F", origin: { ...chrome, id: "F" }, children: [] }]);
  });

  it("sets origin from the source for browser items and keeps origin for local items", () => {
    const copied: Item = { ...bookmark("x", "L", local), origin: { ...chrome, id: "orig-x" } };
    const plain = bookmark("y", "L", local);
    const browser = bookmark("z", "F");
    const [a, b, c] = copyTree([copied, plain, browser], new Map());
    expect(a.origin).toEqual({ ...chrome, id: "orig-x" });
    expect(b.origin).toBeNull();
    expect(c).toEqual({ kind: "bookmark", name: "z", url: "https://example.com/z", origin: { ...chrome, id: "z" }, children: [] });
  });
});

describe("copyTree names", () => {
  it("names a folder with no name as the store will, so a clash with it is found", () => {
    const nameless = folder("N", null, chrome, "  ");
    const [node] = copyTree([nameless], new Map());
    expect(node.name).toBe("Untitled folder");
    expect(findClashes([node], [folder("U", "T", local, "Untitled folder")])).toEqual([{ index: 0, name: "Untitled folder" }]);
  });
});

describe("findClashes", () => {
  it("matches folder names ignoring case and spacing, against the target and earlier folders in the copy", () => {
    const target = [folder("R", "T", local, "Rust"), bookmark("go", "T", local)];
    const nodes: CopyNode[] = [
      { kind: "folder", name: " rust ", children: [] },
      { kind: "folder", name: "Go", children: [] },
      { kind: "bookmark", name: "Go", url: "https://go.dev", children: [] },
      { kind: "folder", name: "go", children: [] }
    ];
    expect(findClashes(nodes, target)).toEqual([{ index: 0, name: " rust " }, { index: 3, name: "go" }]);
  });
});

describe("copyTargets", () => {
  const folders = [
    folder("A", null, local, "Research"),
    folder("B", null, local, "Reading"),
    folder("A1", "A", local, "Rust"),
    folder("A1x", "A1", local, "Async"),
    folder("A2", "A", local, "Go")
  ];

  it("hides a folder but still lists the folders inside it", () => {
    expect(copyTargets(folders, { hide: new Set(["A"]) }).map(option => option.path)).toEqual([
      "Research / Rust", "Research / Rust / Async", "Research / Go", "Reading"
    ]);
  });

  it("lists every local folder by path in tree order", () => {
    expect(copyTargets(folders, {}).map(option => option.path)).toEqual([
      "Research", "Research / Rust", "Research / Rust / Async", "Research / Go", "Reading"
    ]);
  });

  it("puts the last used folder first", () => {
    expect(copyTargets(folders, { lastUsed: "A2" }).map(option => option.id)).toEqual(["A2", "A", "A1", "A1x", "B"]);
  });

  it("ignores a last used folder that no longer exists", () => {
    expect(copyTargets(folders, { lastUsed: "gone" })[0].id).toBe("A");
  });

  it("leaves out an excluded folder with its descendants", () => {
    expect(copyTargets(folders, { exclude: new Set(["A1"]), lastUsed: "A1x" }).map(option => option.id)).toEqual(["A", "A2", "B"]);
  });
});
