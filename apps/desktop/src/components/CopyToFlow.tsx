import { useRef, useState } from "react";
import { copyTargets, findClashes, type Clash, type ClashChoice, type CopyNode, type ProfileData } from "@bookmarktivity/core";
import { copySummary } from "../copyTo";
import type { LocalApi } from "../local";
import { CopyClashDialog } from "./CopyClashDialog";
import { CopyToDialog } from "./CopyToDialog";

/** What to copy, as built from the results or the sidebar. */
export interface CopyRequest {
  title: string;
  nodes: CopyNode[];
  /** Local folders being copied: neither they nor anything inside them can be the target. */
  exclude: ReadonlySet<string>;
  /** Puts focus back where the copy started. */
  returnFocus: () => void;
}

interface Target { id: string; name: string }

type Flow =
  | { stage: "pick"; request: CopyRequest }
  | { stage: "clash"; request: CopyRequest; target: Target; clashes: Clash[]; answers: Record<number, ClashChoice>; created: boolean };

interface CopyToOptions {
  localApi: LocalApi;
  /** The local folders and bookmarks as last read. */
  local: ProfileData | undefined;
  lastUsed: string | null | undefined;
  applyLocal: (data: ProfileData) => void;
  notify: (message: string) => void;
  /** Remembers the folder used, to offer it first next time. */
  saveLastUsed: (id: string) => void;
}

/** Shows "Copying…" only for copies slower than this. */
const slowCopyMs = 500;

/** Copy To: pick a local folder, settle name clashes, then copy in one request and report the outcome. */
export function useCopyTo({ localApi, local, lastUsed, applyLocal, notify, saveLastUsed }: CopyToOptions) {
  const [flow, setFlow] = useState<Flow | null>(null);
  const [copying, setCopying] = useState(false);
  const running = useRef(false);
  const creating = useRef(false);

  /** A folder made by "Create folder" is part of the copy: if the copy is cancelled or fails, it goes too. */
  const discardCreated = (target: Target) => {
    localApi.remove(target.id).then(change => applyLocal(change.data), () => {});
  };

  const start = (request: CopyRequest) => {
    if (running.current) { notify("A copy is still running"); return; }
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
    running.current = true;
    setCopying(true);
    const slow = window.setTimeout(() => notify("Copying…"), slowCopyMs);
    try {
      const { data, ...counts } = await localApi.copy(target.id, request.nodes, answers);
      applyLocal(data);
      window.clearTimeout(slow);
      notify(copySummary(counts, target.name));
      saveLastUsed(target.id);
    } catch (error) {
      window.clearTimeout(slow);
      if (created) discardCreated(target);
      notify(String(error));
    } finally {
      running.current = false;
      setCopying(false);
    }
  };

  const copyInto = (request: CopyRequest, target: Target, data: ProfileData | undefined, created = false) => {
    const inTarget = [...(data?.folders ?? []), ...(data?.bookmarks ?? [])].filter(item => item.parentId === target.id);
    const clashes = findClashes(request.nodes, inTarget);
    if (clashes.length) setFlow({ stage: "clash", request, target, clashes, answers: {}, created });
    else void run(request, target, {}, created);
  };

  const choose = (request: CopyRequest, id: string) => {
    const folder = local?.folders.find(item => item.id === id);
    if (folder) copyInto(request, { id, name: folder.name }, local);
  };

  const create = async (request: CopyRequest, name: string) => {
    // A second Enter while the folder is being made would make a second folder.
    if (creating.current) return;
    creating.current = true;
    try {
      const change = await localApi.createFolder(null, name);
      applyLocal(change.data);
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

  const element = flow?.stage === "pick"
    ? <CopyToDialog title={flow.request.title} options={copyTargets(local?.folders ?? [], { exclude: flow.request.exclude, lastUsed })}
      onChoose={id => choose(flow.request, id)} onCreate={name => void create(flow.request, name)} onClose={cancel} />
    : flow?.stage === "clash"
      ? <CopyClashDialog key={flow.clashes[0].index} name={flow.clashes[0].name.trim()} remaining={flow.clashes.length - 1} onAnswer={answer} onCancel={cancel} />
      : null;

  return { start, cancel, element, open: flow !== null, copying };
}
