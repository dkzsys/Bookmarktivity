import { describe, expect, it } from "vitest";
import {
  emptySelection,
  extendSelection,
  isUnderSelected,
  pruneSelection,
  selectAll,
  selectedInOrder,
  selectOnly,
  toggleSelection,
  type Selection
} from "./selection";

const order = ["a", "b", "c", "d", "e"];
const ids = (selection: Selection) => [...selection.ids].sort();

describe("selection model", () => {
  it("starts empty with no anchor", () => {
    expect(ids(emptySelection)).toEqual([]);
    expect(emptySelection.anchor).toBeNull();
    expect(emptySelection.focus).toBeNull();
  });

  it("plain click selects only that item and sets the anchor", () => {
    const selection = selectOnly("c");
    expect(ids(selection)).toEqual(["c"]);
    expect(selection.anchor).toBe("c");
    expect(selection.focus).toBe("c");
  });

  it("toggle adds an unselected item and keeps the others", () => {
    const selection = toggleSelection(selectOnly("a"), "c");
    expect(ids(selection)).toEqual(["a", "c"]);
    expect(selection.anchor).toBe("c");
  });

  it("toggle removes a selected item", () => {
    const selection = toggleSelection(toggleSelection(selectOnly("a"), "c"), "a");
    expect(ids(selection)).toEqual(["c"]);
    expect(selection.anchor).toBe("a");
    expect(selection.focus).toBe("a");
  });

  it("extend selects the range from the anchor, in either direction", () => {
    expect(ids(extendSelection(selectOnly("b"), order, "d"))).toEqual(["b", "c", "d"]);
    expect(ids(extendSelection(selectOnly("d"), order, "b"))).toEqual(["b", "c", "d"]);
  });

  it("extend keeps the anchor and moves the focus", () => {
    const selection = extendSelection(selectOnly("b"), order, "d");
    expect(selection.anchor).toBe("b");
    expect(selection.focus).toBe("d");
  });

  it("extending again replaces the previous range instead of growing it", () => {
    const wide = extendSelection(selectOnly("c"), order, "e");
    expect(ids(extendSelection(wide, order, "d"))).toEqual(["c", "d"]);
  });

  it("extend keeps items toggled outside the previous range", () => {
    const base = toggleSelection(selectOnly("a"), "c");
    expect(ids(extendSelection(base, order, "e"))).toEqual(["a", "c", "d", "e"]);
  });

  it("extend without an anchor in the order selects just the target", () => {
    expect(ids(extendSelection(emptySelection, order, "c"))).toEqual(["c"]);
    const stale = selectOnly("gone");
    const selection = extendSelection(stale, order, "c");
    expect(ids(selection)).toEqual(["c"]);
    expect(selection.anchor).toBe("c");
  });

  it("extend works on ids beyond any rendered window", () => {
    const long = Array.from({ length: 10_000 }, (_, index) => `item-${index}`);
    const selection = extendSelection(selectOnly("item-10"), long, "item-9000");
    expect(selection.ids.size).toBe(8_991);
    expect(selection.ids.has("item-500")).toBe(true);
  });

  it("select all selects every item and keeps a valid anchor", () => {
    const selection = selectAll(selectOnly("c"), order);
    expect(ids(selection)).toEqual(order);
    expect(selection.anchor).toBe("c");
    expect(selectAll(emptySelection, order).anchor).toBe("a");
    expect(ids(selectAll(emptySelection, []))).toEqual([]);
  });

  it("prune drops items that are gone and keeps the rest", () => {
    const selection = pruneSelection(selectAll(emptySelection, order), ["a", "c", "x"]);
    expect(ids(selection)).toEqual(["a", "c"]);
  });

  it("prune clears an anchor or focus that is gone", () => {
    const selection = pruneSelection(extendSelection(selectOnly("b"), order, "d"), ["c", "d"]);
    expect(selection.anchor).toBeNull();
    expect(selection.focus).toBe("d");
  });

  it("prune returns the same object when nothing changes", () => {
    const selection = extendSelection(selectOnly("b"), order, "d");
    expect(pruneSelection(selection, order)).toBe(selection);
  });

  it("lists selected ids in display order", () => {
    const selection = toggleSelection(toggleSelection(selectOnly("e"), "a"), "c");
    expect(selectedInOrder(selection, order)).toEqual(["a", "c", "e"]);
  });
});

describe("isUnderSelected", () => {
  const parents = new Map<string, string | null>([["a", null], ["a1", "a"], ["a1x", "a1"], ["b", null]]);

  it("is true for any row below a selected folder", () => {
    expect(isUnderSelected(new Set(["a"]), parents, "a1x")).toBe(true);
    expect(isUnderSelected(new Set(["a1"]), parents, "a1x")).toBe(true);
  });

  it("is false for the selected folder itself, its siblings and unknown rows", () => {
    expect(isUnderSelected(new Set(["a"]), parents, "a")).toBe(false);
    expect(isUnderSelected(new Set(["a"]), parents, "b")).toBe(false);
    expect(isUnderSelected(new Set(["a"]), parents, "zz")).toBe(false);
  });
});
