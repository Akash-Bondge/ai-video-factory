"use client";

import { useActionState, useState } from "react";
import type { SaveState } from "@/components/version-form";
import { type Beat, type Structure, STRUCTURES } from "@/lib/story";

const input = "w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm outline-none focus:border-zinc-900";

export function OutlineEditor({ action, initial }: {
  action: (p: SaveState, f: FormData) => Promise<SaveState>;
  initial: { title: string; structure: Structure; beats: Beat[] } | null;
}) {
  const [state, formAction, pending] = useActionState<SaveState, FormData>(action, {});
  const [structure, setStructure] = useState<Structure>(initial?.structure ?? "shorts_hook_build_payoff");
  const [beats, setBeats] = useState<Beat[]>(
    initial?.beats ?? STRUCTURES.shorts_hook_build_payoff.beats.map((label) => ({ label, text: "" })),
  );
  const update = (i: number, patch: Partial<Beat>) => setBeats((b) => b.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const move = (i: number, d: -1 | 1) => setBeats((b) => {
    const j = i + d;
    if (j < 0 || j >= b.length) return b;
    const c = [...b]; [c[i], c[j]] = [c[j], c[i]]; return c;
  });
  function applyTemplate(s: Structure) {
    setStructure(s);
    const empty = beats.every((b) => !b.text.trim());
    if (s !== "custom" && (empty || confirm("Replace the current beats with this template? (Your text is kept in older versions once saved.)"))) {
      setBeats(STRUCTURES[s].beats.map((label) => ({ label, text: "" })));
    }
  }

  return (
    <form action={formAction} className="space-y-3 rounded-2xl border border-zinc-200 bg-white p-5">
      <input type="hidden" name="beats" value={JSON.stringify(beats)} />
      <input type="hidden" name="structure" value={structure} />
      <div className="grid gap-3 sm:grid-cols-[1fr_16rem]">
        <label className="text-sm font-medium">Outline title<input name="title" required maxLength={200} defaultValue={initial?.title ?? "Outline"} className={`mt-1 ${input}`} /></label>
        <label className="text-sm font-medium">Structure
          <select value={structure} onChange={(e) => applyTemplate(e.target.value as Structure)} className={`mt-1 ${input}`}>
            {Object.entries(STRUCTURES).map(([v, s]) => <option key={v} value={v}>{s.label}</option>)}
          </select>
        </label>
      </div>
      <ol className="space-y-2">
        {beats.map((b, i) => (
          <li key={i} className="rounded-xl border border-zinc-200 p-3">
            <div className="flex items-center gap-2">
              <span className="w-6 text-sm font-semibold text-zinc-400">{i + 1}</span>
              <input value={b.label} onChange={(e) => update(i, { label: e.target.value })} maxLength={200} aria-label="Beat label" className={`${input} font-medium`} />
              <button type="button" onClick={() => move(i, -1)} disabled={i === 0} className="rounded border px-2 py-1 text-xs disabled:opacity-30" aria-label="Move up">↑</button>
              <button type="button" onClick={() => move(i, 1)} disabled={i === beats.length - 1} className="rounded border px-2 py-1 text-xs disabled:opacity-30" aria-label="Move down">↓</button>
              <button type="button" onClick={() => setBeats((x) => x.filter((_, j) => j !== i))} className="rounded border px-2 py-1 text-xs" aria-label="Remove beat">✕</button>
            </div>
            <textarea value={b.text} onChange={(e) => update(i, { text: e.target.value })} rows={2} maxLength={5000} aria-label="Beat text" placeholder="What happens" className={`mt-2 ${input}`} />
          </li>
        ))}
      </ol>
      <button type="button" onClick={() => setBeats((b) => [...b, { label: `Beat ${b.length + 1}`, text: "" }])} disabled={beats.length >= 100}
        className="rounded-lg border border-zinc-300 px-3 py-1.5 text-sm">+ Add beat</button>
      <label className="block text-sm font-medium">What changed? <span className="font-normal text-zinc-500">(optional)</span><input name="change_note" maxLength={500} className={`mt-1 ${input}`} /></label>
      <div className="flex items-center gap-3">
        <button disabled={pending} className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-60">{pending ? "Saving…" : "Save outline version"}</button>
        {!pending && state.error && <p role="alert" className="text-sm text-red-600">{state.error}</p>}
        {!pending && state.saved && <p role="status" className="text-sm text-green-700">Saved as version {state.saved}</p>}
      </div>
    </form>
  );
}
