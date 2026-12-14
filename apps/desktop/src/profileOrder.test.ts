import { describe, expect, it } from "vitest";
import { arrange, blockOrder, fullOrder, moveAmong, moveWithinSlots, neighbour, visibleOrder } from "./profileOrder";

describe("profile order", () => {
  it("starts with Local, then the profiles as discovered", () => {
    expect(fullOrder([], "local", ["a", "b"])).toEqual(["local", "a", "b"]);
  });

  it("keeps the saved order, unknown ids included, and adds the rest after it", () => {
    expect(fullOrder(["b", "gone", "local"], "local", ["a", "b"])).toEqual(["b", "gone", "local", "a"]);
  });

  it("shows only the groups in view", () => {
    expect(visibleOrder(["b", "gone", "local", "a"], new Set(["local", "a", "b"]))).toEqual(["b", "local", "a"]);
  });

  it("moves a group up into the place of the one it lands on", () => {
    expect(moveAmong(["local", "a", "x", "b"], ["local", "a", "b"], "b", "a")).toEqual(["local", "b", "a", "x"]);
  });

  it("moves a group down into the place of the one it lands on", () => {
    expect(moveAmong(["local", "a", "b"], ["local", "a", "b"], "local", "b")).toEqual(["a", "b", "local"]);
  });

  it("leaves the order alone for a drop onto itself or an unknown group", () => {
    const order = ["local", "a"];
    expect(moveAmong(order, order, "a", "a")).toBe(order);
    expect(moveAmong(order, order, "a", "zzz")).toBe(order);
    expect(moveWithinSlots(order, ["a"], "a", "a")).toBe(order);
  });

  it("moves within one browser using the places its profiles already hold", () => {
    expect(moveWithinSlots(["local", "e1", "c1", "e2"], ["e1", "e2"], "e2", "e1")).toEqual(["local", "e2", "c1", "e1"]);
    expect(moveWithinSlots(["e1", "e2", "e3"], ["e1", "e2", "e3"], "e1", "e3")).toEqual(["e2", "e3", "e1"]);
  });

  it("finds the neighbouring group, or none at an end", () => {
    expect(neighbour(["a", "b", "c"], "a", -1)).toBeNull();
    expect(neighbour(["a", "b", "c"], "b", 1)).toBe("c");
  });

  const blockOf = (id: string) => id === "local" ? "local" : id.startsWith("c") ? "chrome" : id.startsWith("e") ? "edge" : null;

  it("puts the blocks in their default order when none is saved", () => {
    expect(blockOrder([], [], blockOf, ["local", "edge", "chrome"])).toEqual(["local", "edge", "chrome"]);
  });

  it("keeps the saved block order, skipping unknown blocks", () => {
    expect(blockOrder(["chrome", "bogus"], [], blockOf, ["local", "edge", "chrome"])).toEqual(["chrome", "local", "edge"]);
  });

  it("gathers a mixed profile order by first appearance", () => {
    expect(blockOrder([], ["c1", "local", "e1", "c2"], blockOf, ["local", "edge", "chrome"])).toEqual(["chrome", "local", "edge"]);
  });

  it("arranges each block's profiles together", () => {
    expect(arrange(["chrome", "local", "edge"], ["e1", "c1", "local", "gone", "c2", "e2"], blockOf)).toEqual(["c1", "c2", "local", "e1", "e2"]);
  });
});
