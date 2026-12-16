"use client";

import { useActionState, useMemo, useState } from "react";
import type { SaveState } from "@/components/version-form";
import { type Block, BLOCK_LABELS, type BlockType, estimate, formatSeconds } from "@/lib/script";

const STYLE: Record<BlockType, string> = {
  scene: "border-zinc-900 bg-zinc-50 font-semibold uppercase tracking-wide",
  narration: "border-zinc-300",
  dialogue: "border-violet-300",
  description: "border-zinc-200 italic text-zinc-600",
};

export function ScriptEditor({ action, initial, characters, wordsPerMinute, targetSeconds }: {
  action: (p: SaveState, f: FormData) => Promise<SaveState>;
  initial: { title: string; blocks: Block[] } | null;
  characters: { id: string; name: string }[];
  wordsPerMinute: number;
  targetSeconds: number | null;
}) {
  const [state, formAction, pending] = useActionState<SaveState, FormData>(action, {});
  const [blocks, setBlocks] = useState<Block[]>(initial?.blocks ?? [
    { type: "scene", text: "Opening" }, { type: "narration", text: "" },
  ]);
  const [dirty, setDirty] = useState(false);
  const est = useMemo(() => estimate(blocks, wordsPerMinute), [blocks, wordsPerMinute]);
  const change = (fn: (b: Block[]) => Block[]) => { setBlocks(fn); setDirty(true); };
  const update = (i: number, patch: Partial<Block>) => change((b) => b.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const insertAfter = (i: number, type: BlockType) => change((b) => [...b.slice(0, i + 1), { type, text: "", ...(type === "dialogue" ? { character_id: characters[0]?.id ?? null } : {}) }, ...b.slice(i + 1)]);
  const move = (i: number, d: -1 | 1) => change((b) => {
    const j = i + d; if (j < 0 || j >= b.length) return b;
    const c = [...b]; [c[i], c[j]] = [c[j], c[i]]; return c;
  });
  let sceneNo = 0;
  const over = targetSeconds ? est.totalSeconds - targetSeconds : 0;

  return (
    <form action={(f) => { setDirty(false); return formAction(f); }} className="space-y-4">
      <input type="hidden" name="blocks" value={JSON.stringify(blocks)} />
      <div className="sticky top-0 z-10 flex flex-wrap items-center gap-3 rounded-2xl border border-zinc-200 bg-white/95 p-3 backdrop-blur">
        <input name="title" required maxLength={200} defaultValue={initial?.title ?? "Script"} aria-label="Script title"
          className="min-w-48 flex-1 rounded-lg border border-zinc-300 px-3 py-2 text-sm font-medium" />
        <span className={`text-sm ${targetSeconds && Math.abs(over) > targetSeconds * 0.15 ? "text-amber-700" : "text-zinc-600"}`}>
          ≈ {formatSeconds(est.totalSeconds)} spoken{targetSeconds ? ` · target ${formatSeconds(targetSeconds)}` : ""}
        </span>
        <input name="change_note" maxLength={500} placeholder="What changed? (optional)" className="w-56 rounded-lg border border-zinc-300 px-3 py-2 text-sm" />
        <button disabled={pending} className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-60">
          {pending ? "Saving…" : "Save as new version"}
        </button>
        {!pending && state.error && <span role="alert" className="text-sm text-red-600">{state.error}</span>}
        {!pending && state.saved && !dirty && <span role="status" className="text-sm text-green-700">Saved as version {state.saved}</span>}
        {dirty && <span className="text-xs text-amber-700">Unsaved changes</span>}
      </div>
      {est.untitledWords > 0 && <p className="text-sm text-amber-700">Some text is above the first scene heading; it won&apos;t become part of a scene.</p>}

      <ol className="space-y-2">
        {blocks.map((b, i) => {
          if (b.type === "scene") sceneNo++;
          const sceneEst = b.type === "scene" ? est.scenes[sceneNo - 1] : null;
          return (
            <li key={i} className={`rounded-xl border-l-4 bg-white p-3 shadow-sm ${STYLE[b.type]}`}>
              <div className="mb-2 flex flex-wrap items-center gap-2 text-xs normal-case not-italic">
                <select value={b.type} onChange={(e) => update(i, { type: e.target.value as BlockType })} aria-label="Block type"
                  className="rounded border border-zinc-300 bg-white px-1.5 py-0.5 font-normal normal-case tracking-normal">
                  {Object.entries(BLOCK_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
                {b.type === "dialogue" && (
                  <select value={b.character_id ?? ""} onChange={(e) => update(i, { character_id: e.target.value || null })} aria-label="Speaker"
                    className="rounded border border-violet-300 bg-white px-1.5 py-0.5 font-normal">
                    <option value="">Unassigned speaker</option>
                    {characters.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                )}
                {sceneEst && <span className="font-normal normal-case tracking-normal text-zinc-500">Scene {sceneEst.index} · {sceneEst.words} words · ≈ {formatSeconds(sceneEst.seconds)}</span>}
                <span className="ml-auto flex gap-1 font-normal normal-case tracking-normal">
                  <button type="button" onClick={() => move(i, -1)} disabled={i === 0} className="rounded border px-1.5 disabled:opacity-30" aria-label="Move up">↑</button>
                  <button type="button" onClick={() => move(i, 1)} disabled={i === blocks.length - 1} className="rounded border px-1.5 disabled:opacity-30" aria-label="Move down">↓</button>
                  <button type="button" onClick={() => change((x) => x.filter((_, j) => j !== i))} className="rounded border px-1.5" aria-label="Delete block">✕</button>
                </span>
              </div>
              <textarea value={b.text} onChange={(e) => update(i, { text: e.target.value })} rows={b.type === "scene" ? 1 : 3} maxLength={10000}
                aria-label={BLOCK_LABELS[b.type]}
                placeholder={b.type === "scene" ? "Scene heading, e.g. EXT. CLIFF — STORM" : b.type === "description" ? "What we see (not spoken)" : "Spoken words"}
                className="w-full resize-y rounded-lg border border-zinc-200 px-3 py-2 text-sm font-normal normal-case tracking-normal outline-none focus:border-zinc-900" />
              <div className="mt-1 flex flex-wrap gap-1 text-[11px] font-normal normal-case not-italic tracking-normal text-zinc-500">
                Add below:
                {(Object.keys(BLOCK_LABELS) as BlockType[]).map((t) => (
                  <button key={t} type="button" onClick={() => insertAfter(i, t)} className="rounded border border-zinc-200 px-1.5 hover:bg-zinc-50">+ {BLOCK_LABELS[t]}</button>
                ))}
              </div>
            </li>
          );
        })}
      </ol>
      {blocks.length === 0 && (
        <button type="button" onClick={() => change(() => [{ type: "scene", text: "" }])} className="rounded-lg border border-zinc-300 px-3 py-2 text-sm">+ Add first scene</button>
      )}
    </form>
  );
}
