"use client";

import { useActionState } from "react";
import type { ReviewState } from "./actions";

const input = "mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm";

export function OriginalityForm({ action, conceptVersionId, versionNumber }: {
  action: (p: ReviewState, f: FormData) => Promise<ReviewState>; conceptVersionId: string; versionNumber: number;
}) {
  const [state, formAction, pending] = useActionState<ReviewState, FormData>(action, {});
  return (
    <form action={formAction} className="space-y-3 rounded-2xl border border-zinc-200 bg-white p-5">
      <input type="hidden" name="concept_version_id" value={conceptVersionId} />
      <p className="text-sm font-semibold">Originality review of concept version {versionNumber}</p>
      <label className="block text-sm">Similar works you checked<textarea name="similar_works_checked" rows={2} className={input} placeholder="Videos, books or channels with a similar idea" /></label>
      <label className="block text-sm">How this story is different<textarea name="differences" rows={2} className={input} /></label>
      <div className="space-y-1 text-sm">
        <label className="flex items-center gap-2"><input type="checkbox" name="no_copied_text" /> No text, plot or dialogue is copied from anyone else</label>
        <label className="flex items-center gap-2"><input type="checkbox" name="sources_for_facts_only" /> Research sources are used only for facts, in my own words</label>
        <label className="flex items-center gap-2"><input type="checkbox" name="no_impersonation" /> No real person or brand is impersonated or misrepresented</label>
      </div>
      <label className="block text-sm">Notes<input name="notes" className={input} /></label>
      <div className="flex flex-wrap items-center gap-3">
        <select name="decision" defaultValue="passed" className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm">
          <option value="passed">Passed</option><option value="needs_work">Needs work</option>
        </select>
        <button disabled={pending} className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-60">{pending ? "Saving…" : "Record review"}</button>
        {!pending && state.error && <p role="alert" className="text-sm text-red-600">{state.error}</p>}
        {!pending && state.saved && <p role="status" className="text-sm text-green-700">Recorded</p>}
      </div>
    </form>
  );
}
