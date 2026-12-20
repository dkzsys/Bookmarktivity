/**
 * Multi-selection over an ordered list of item ids, such as the visible search results.
 *
 * The model works on ids and the full display order, never on rendered rows, so ranges
 * cover rows a virtualised list has not drawn. Every function returns a new value.
 *
 * - `anchor` is where a Shift range starts: the last item clicked or toggled.
 * - `focus` is the moving end of the range: the item Shift-click or Shift+arrow reached last.
 */
export interface Selection {
  readonly ids: ReadonlySet<string>;
  readonly anchor: string | null;
  readonly focus: string | null;
}

export const emptySelection: Selection = { ids: new Set(), anchor: null, focus: null };

/** Plain click or arrow: select only this item. */
export function selectOnly(id: string): Selection {
  return { ids: new Set([id]), anchor: id, focus: id };
}

/** Cmd/Ctrl-click: add or remove one item; it becomes the anchor for later ranges. */
export function toggleSelection(selection: Selection, id: string): Selection {
  const ids = new Set(selection.ids);
  if (ids.has(id)) ids.delete(id);
  else ids.add(id);
  return { ids, anchor: id, focus: id };
}

function range(order: readonly string[], from: string, to: string): string[] {
  const start = order.indexOf(from);
  const end = order.indexOf(to);
  if (start < 0 || end < 0) return [];
  return order.slice(Math.min(start, end), Math.max(start, end) + 1);
}

/**
 * Shift-click or Shift+arrow: select from the anchor to `id`. The range from the previous
 * Shift step is replaced, so moving back shrinks it; items toggled outside it stay selected.
 */
export function extendSelection(selection: Selection, order: readonly string[], id: string): Selection {
  const { anchor, focus } = selection;
  if (!anchor || !order.includes(anchor)) return selectOnly(id);
  const ids = new Set(selection.ids);
  if (focus) for (const previous of range(order, anchor, focus)) ids.delete(previous);
  for (const next of range(order, anchor, id)) ids.add(next);
  return { ids, anchor, focus: id };
}

/** Select all: every id in the order. Keeps the anchor and focus when they are still listed. */
export function selectAll(selection: Selection, order: readonly string[]): Selection {
  const first = order[0] ?? null;
  const listed = (id: string | null) => (id && order.includes(id) ? id : first);
  return { ids: new Set(order), anchor: listed(selection.anchor), focus: listed(selection.focus) };
}

/**
 * After the results change: keep only ids still present. Returns the same object when
 * nothing was dropped, so callers can skip a state update.
 */
export function pruneSelection(selection: Selection, order: readonly string[]): Selection {
  const present = new Set(order);
  const ids = new Set([...selection.ids].filter(id => present.has(id)));
  const anchor = selection.anchor && present.has(selection.anchor) ? selection.anchor : null;
  const focus = selection.focus && present.has(selection.focus) ? selection.focus : null;
  if (ids.size === selection.ids.size && anchor === selection.anchor && focus === selection.focus) return selection;
  return { ids, anchor, focus };
}

/** Selected ids in display order, for actions such as Copy URLs. */
export function selectedInOrder(selection: Selection, order: readonly string[]): string[] {
  return order.filter(id => selection.ids.has(id));
}

/** Whether a row sits below a selected folder (not the folder itself), walking up a parent map such as `arrangeTree(...).parents`. */
export function isUnderSelected(ids: ReadonlySet<string>, parents: ReadonlyMap<string, string | null>, id: string): boolean {
  for (let parent = parents.get(id); parent; parent = parents.get(parent)) if (ids.has(parent)) return true;
  return false;
}
