// The order of the sidebar's profile groups (Local included), which also sets Cmd+1–9.
// A move "takes the place" of the group it lands on: after it when moving down, before it when moving up.

/** The saved ids in order (kept even when not found right now), then every other id: Local first, then discovery order. */
export function fullOrder(saved: string[], localId: string, profileIds: string[]): string[] {
  const order = [...new Set(saved)];
  const known = new Set(order);
  for (const id of [localId, ...profileIds]) if (!known.has(id)) { order.push(id); known.add(id); }
  return order;
}

export const visibleOrder = (order: string[], shown: Set<string>) => order.filter(id => shown.has(id));

/** `seq` with `id` taken out and put in `targetId`'s place; null when the move does nothing. */
function takePlace(seq: string[], id: string, targetId: string): string[] | null {
  const from = seq.indexOf(id), to = seq.indexOf(targetId);
  if (id === targetId || from < 0 || to < 0) return null;
  const next = seq.filter(value => value !== id);
  next.splice(next.indexOf(targetId) + (from < to ? 1 : 0), 0, id);
  return next;
}

/** A sidebar move among the groups in view; groups out of view keep their relative place. */
export function moveAmong(order: string[], shown: string[], id: string, targetId: string): string[] {
  const moved = takePlace(shown, id, targetId);
  if (!moved) return order;
  const next = order.filter(value => value !== id);
  const after = moved.indexOf(id) > moved.indexOf(targetId);
  next.splice(next.indexOf(targetId) + (after ? 1 : 0), 0, id);
  return next;
}

/** A move within one browser's profiles: they swap among the places they already hold in `order`. */
export function moveWithinSlots(order: string[], group: string[], id: string, targetId: string): string[] {
  const moved = takePlace(group, id, targetId);
  if (!moved) return order;
  const members = new Set(group);
  let index = 0;
  return order.map(value => members.has(value) ? moved[index++] : value);
}

export function neighbour(seq: string[], id: string, step: -1 | 1): string | null {
  const index = seq.indexOf(id);
  return index < 0 ? null : seq[index + step] ?? null;
}

// Blocks: Local and each browser. A browser's profiles always sit together, so the sidebar and Settings match.

/** The saved blocks that still exist; with none saved, blocks by first appearance in the profile order; then the rest. */
export function blockOrder(savedBlocks: string[], savedProfiles: string[], blockOf: (id: string) => string | null, allBlocks: string[]): string[] {
  const all = new Set(allBlocks);
  let order = [...new Set(savedBlocks.filter(block => all.has(block)))];
  if (!order.length) order = [...new Set(savedProfiles.map(blockOf).filter((block): block is string => block !== null && all.has(block)))];
  return [...order, ...allBlocks.filter(block => !order.includes(block))];
}

/** Each block's ids in `order` order, block after block; ids with no block are left out. */
export function arrange(blocks: string[], order: string[], blockOf: (id: string) => string | null): string[] {
  return blocks.flatMap(block => order.filter(id => blockOf(id) === block));
}
