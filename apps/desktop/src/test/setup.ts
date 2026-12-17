import { cleanup } from "@testing-library/react";
import { search, type Item, type SearchOptions } from "@bookmarktivity/core";
import { afterEach } from "vitest";

// jsdom has no Web Workers. This stand-in answers search messages the way search.worker.ts
// does, asynchronously, so the app's worker protocol is exercised unchanged.
class SearchWorker {
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  private items: Item[] = [];
  private terminated = false;
  postMessage(message: { type: "data"; items: Item[] } | { type: "search"; id: number; options: SearchOptions }) {
    if (message.type === "data") { this.items = message.items; return; }
    setTimeout(() => {
      if (!this.terminated) this.onmessage?.({ data: { id: message.id, result: search(this.items, message.options) } } as MessageEvent);
    }, 0);
  }
  terminate() { this.terminated = true; }
}
globalThis.Worker = SearchWorker as unknown as typeof Worker;

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

Element.prototype.scrollIntoView ??= function scrollIntoView() {};
Element.prototype.scrollTo ??= function scrollTo() {};

// Animation frames still pending when a test ends would run in the next test, against its
// freshly rendered rows, and could move focus there (such as onto a sidebar folder with the same
// ID). Each test's frames are cancelled when it ends.
const pendingFrames = new Set<number>();
const requestFrame = window.requestAnimationFrame.bind(window);
const cancelFrame = window.cancelAnimationFrame.bind(window);
window.requestAnimationFrame = (callback: FrameRequestCallback) => {
  const id = requestFrame(time => { pendingFrames.delete(id); callback(time); });
  pendingFrames.add(id);
  return id;
};
window.cancelAnimationFrame = (id: number) => { pendingFrames.delete(id); cancelFrame(id); };

afterEach(() => {
  for (const id of pendingFrames) cancelFrame(id);
  pendingFrames.clear();
  cleanup();
  window.localStorage.clear();
});
