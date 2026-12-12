import { describe, expect, it } from "vitest";
import { arrangeTree, resultBookmarksUnder, type Item } from "./index";

const source = { browserId: "edge", profileId: "work", profileName: "work" };
const folder = (id: string, parentId: string | null): Item => ({ kind: "folder", id, parentId, name: id, source });
const bookmark = (id: string, parentId: string): Item => ({ kind: "bookmark", id, parentId, name: id, url: `https://example.com/${id}`, source });

describe("resultBookmarksUnder", () => {
  it("returns bookmarks at any depth under a folder, in tree order", () => {
    const { children } = arrangeTree([folder("net", null), bookmark("a", "net"), folder("sec", "net"), bookmark("b", "sec"), bookmark("c", "net")], new Set(["sec"]));
    expect(resultBookmarksUnder(children, "net").map(item => item.id)).toEqual(["a", "b", "c"]);
  });

  it("returns nothing for a folder with no children in the map", () => {
    const { children } = arrangeTree([folder("net", null)], new Set());
    expect(resultBookmarksUnder(children, "net")).toEqual([]);
    expect(resultBookmarksUnder(children, "missing")).toEqual([]);
  });

  it("stops on a cycle", () => {
    const children = new Map<string, Item[]>([["x", [folder("y", "x")]], ["y", [folder("x", "y"), bookmark("b", "y")]]]);
    expect(resultBookmarksUnder(children, "x").map(item => item.id)).toEqual(["b"]);
  });
});
