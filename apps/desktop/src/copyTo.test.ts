import { describe, expect, it } from "vitest";
import { copySummary, copyTitle } from "./copyTo";

const counts = (copiedBookmarks: number, copiedFolders = 0, skipped = 0, invalid = 0) => ({ copiedBookmarks, copiedFolders, skipped, invalid });

describe("copySummary", () => {
  it("names what was copied and where", () => {
    expect(copySummary(counts(1), "Reading list")).toBe("Copied 1 bookmark to Reading list");
    expect(copySummary(counts(1800), "Research")).toBe(`Copied ${(1800).toLocaleString()} bookmarks to Research`);
    expect(copySummary(counts(18, 3), "Research")).toBe("Copied 3 folders and 18 bookmarks to Research");
    expect(copySummary(counts(2, 1), "Research")).toBe("Copied 1 folder and 2 bookmarks to Research");
  });

  it("says when only empty folders were copied or nothing was new", () => {
    expect(copySummary(counts(0, 1), "Research")).toBe("Copied 1 empty folder to Research");
    expect(copySummary(counts(0, 2), "Research")).toBe("Copied 2 empty folders to Research");
    expect(copySummary(counts(0, 0, 4), "Research")).toBe("Nothing new to copy to Research · 4 already there");
  });

  it("adds what was skipped and what could not be copied", () => {
    expect(copySummary(counts(18, 0, 2), "Research")).toBe("Copied 18 bookmarks to Research · 2 already there");
    expect(copySummary(counts(5, 0, 1, 1), "Research")).toBe("Copied 5 bookmarks to Research · 1 already there · 1 couldn't be copied");
  });
});

describe("copyTitle", () => {
  it("names one item, a partly listed folder, or a count", () => {
    expect(copyTitle([{ name: "Plan" }])).toBe("Copy Plan to…");
    expect(copyTitle([{ name: "Rust", found: 5, total: 9 }])).toBe("Copy Rust (5 of 9 bookmarks) to…");
    expect(copyTitle([{ name: "Rust", found: 9, total: 9 }])).toBe("Copy Rust to…");
    expect(copyTitle([{ name: "Rust", found: 0, total: 1 }])).toBe("Copy Rust (0 of 1 bookmark) to…");
    expect(copyTitle([{ name: "A" }, { name: "B" }, { name: "C" }])).toBe("Copy 3 items to…");
  });
});
