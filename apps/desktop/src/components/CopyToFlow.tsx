import { useRef, useState } from "react";
import { copyTargets, findClashes, type Clash, type ClashChoice, type CopyNode, type ProfileData } from "@bookmarktivity/core";
import { TOP_LEVEL_ID, copySummary, moveSummary } from "../copyTo";
import type { LocalApi, LocalHistory } from "../local";
import type { ToastAction } from "./Toast";
import { CopyClashDialog } from "./CopyClashDialog";
import { CopyToDialog } from "./CopyToDialog";

/** What to copy or move, as built from the results or the sidebar. */
export interface CopyRequest {
  title: string;
  /** What lands in the target; for a move only the kinds and names count (to find name clashes). */
  nodes: CopyNode[];
  /** Set for Move To: the local items to move, in the same order as `nodes`. */
  moveIds?: string[];
  /** Local folders being copied: neither they nor anything inside them can be the target. */
  exclude: ReadonlySet<string>;
  /** Folders not offered, though the folders inside them are (for a move, the folder the items are in). */
  hide?: ReadonlySet<string>;
  /** Puts focus back where the copy started. */
  returnFocus: () => void;
}

/** Where items go: a local folder, or the top level of Local when `id` is null. */
interface Target { id: string | null; name: string }

const topLevel: Target = { id: null, name: "Local" };

type Flow =
  | { stage: "pick"; request: CopyRequest }
  | { stage: "clash"; request: CopyRequest; target: Target; clashes: Clash[]; answers: Record<number, ClashChoice>; created: boolean };

interface CopyToOptions {
  localApi: LocalApi;
  /** The local folders and bookmarks as last read. */
  local: ProfileData | undefined;
  lastUsed: string | null | undefined;
  /** Shows the local data, with the undo history when it is known. */
  applyLocal: (data: ProfileData, history?: LocalHistory) => void;
  notify: (message: string, action?: ToastAction) => void;
  /** The toast button that undoes a recorded copy or move. */
  undoAction: ToastAction;
  /** Remembers the folder used, to offer it first next time. */
  saveLastUsed: (id: string) => void;
}

/** Shows "Copying…" only for copies slower than this. */
const slowCopyMs = 500;

/** Copy To and Move To: pick a local folder, settle name clashes, then copy or move in one request and report the outcome. */
export function useCopyTo({ localApi, local, lastUsed, applyLocal, notify, undoAction, saveLastUsed }: CopyToOptions) {
  const [flow, setFlow] = useState<Flow | null>(null);
  const [copying, setCopying] = useState(false);
  const running = useRef<"copy" | "move" | null>(null);
  const creating = useRef(false);

  /** A folder made by "Create folder" is part of the copy: if the copy is cancelled or fails, it goes too. */
  const discardCreated = (target: Target) => {
    if (target.id === null) return;
    localApi.discard(target.id).then(change => applyLocal(change.data, change.history), () => {});
  };

  const start = (request: CopyRequest) => {
    if (running.current) { notify(`A ${running.current} is still running`); return; }
    setFlow({ stage: "pick", request });
  };

  const cancel = () => {
    flow?.request.returnFocus();
    if (flow?.stage === "clash" && flow.created) discardCreated(flow.target);
    setFlow(null);
  };

  const run = async (request: CopyRequest, target: Target, answers: Record<number, ClashChoice>, created = false) => {
    setFlow(null);
    request.returnFocus();
    const moving = request.moveIds !== undefined;
    running.current = moving ? "move" : "copy";
    setCopying(true);
    const slow = window.setTimeout(() => notify(moving ? "Moving…" : "Copying…"), slowCopyMs);
    try {
      let summary: string;
      let recorded: boolean;
      if (request.moveIds) {
        const { data, history, recorded: changed, ...counts } = await localApi.move(target.id, request.moveIds, answers);
        applyLocal(data, history);
        recorded = changed;
        summary = moveSummary(counts, target.name);
      } else {
        const { data, history, recorded: changed, ...counts } = await localApi.copy(target.id, request.nodes, answers);
        applyLocal(data, history);
        recorded = changed;
        summary = copySummary(counts, target.name);
      }
      window.clearTimeout(slow);
      notify(summary, recorded ? undoAction : undefined);
      saveLastUsed(target.id ?? TOP_LEVEL_ID);
    } catch (error) {
      window.clearTimeout(slow);
      if (created) discardCreated(target);
      notify(String(error));
    } finally {
      running.current = null;
      setCopying(false);
    }
  };

  const copyInto = (request: CopyRequest, target: Target, data: ProfileData | undefined, created = false) => {
    // A moved item already in the target does not clash with itself.
    const moving = new Set(request.moveIds);
    const inTarget = [...(data?.folders ?? []), ...(data?.bookmarks ?? [])].filter(item => item.parentId === target.id && !moving.has(item.id));
    const clashes = findClashes(request.nodes, inTarget);
    if (clashes.length) setFlow({ stage: "clash", request, target, clashes, answers: {}, created });
    else void run(request, target, {}, created);
  };

  const choose = (request: CopyRequest, id: string | null) => {
    if (id === null) { copyInto(request, topLevel, local); return; }
    const folder = local?.folders.find(item => item.id === id);
    if (folder) copyInto(request, { id, name: folder.name }, local);
  };

  const create = async (request: CopyRequest, name: string) => {
    // A second Enter while the folder is being made would make a second folder.
    if (creating.current) return;
    creating.current = true;
    try {
      const change = await localApi.createFolder(null, name);
      applyLocal(change.data, change.history);
      const folder = change.data.folders.find(item => item.id === change.id);
      if (folder) copyInto(request, { id: folder.id, name: folder.name }, change.data, true);
    } catch (error) { notify(String(error)); }
    finally { creating.current = false; }
  };

  const answer = (choice: ClashChoice, applyToAll: boolean) => {
    if (flow?.stage !== "clash") return;
    const [current, ...rest] = flow.clashes;
    const answers = { ...flow.answers, [current.index]: choice };
    if (applyToAll) for (const clash of rest) answers[clash.index] = choice;
    if (applyToAll || !rest.length) void run(flow.request, flow.target, answers, flow.created);
    else setFlow({ ...flow, clashes: rest, answers });
  };

  /** Bookmarks always live in a folder; a move whose items are all at the top level already has nothing to do there. */
  const topLevelOffer = (request: CopyRequest): "available" | "needsFolder" | undefined => {
    if (request.moveIds) {
      const moving = new Set(request.moveIds);
      const items = [...(local?.folders ?? []), ...(local?.bookmarks ?? [])].filter(item => moving.has(item.id));
      if (items.every(item => item.parentId === null)) return undefined;
    }
    return request.nodes.some(node => node.kind === "bookmark") ? "needsFolder" : "available";
  };

  const element = flow?.stage === "pick"
    ? <CopyToDialog title={flow.request.title} options={copyTargets(local?.folders ?? [], { exclude: flow.request.exclude, hide: flow.request.hide, lastUsed })}
      onChoose={id => choose(flow.request, id)}
      topLevel={topLevelOffer(flow.request)} startAtTop={lastUsed === TOP_LEVEL_ID} onCreate={name => void create(flow.request, name)} onClose={cancel} />
    : flow?.stage === "clash"
      ? <CopyClashDialog key={flow.clashes[0].index} name={flow.clashes[0].name.trim()} remaining={flow.clashes.length - 1} onAnswer={answer} onCancel={cancel} />
      : null;

  return { start, cancel, element, open: flow !== null, copying };
}
