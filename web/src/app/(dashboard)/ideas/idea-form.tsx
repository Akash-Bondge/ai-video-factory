"use client";

import { useActionState, useEffect, useRef } from "react";
import type { Idea } from "@/lib/research";
import type { FormState } from "./actions";

const input = "mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm outline-none focus:border-zinc-900";

export function IdeaForm({ action, idea, submitLabel, compact }: {
  action: (p: FormState, f: FormData) => Promise<FormState>; idea?: Idea; submitLabel: string; compact?: boolean;
}) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(action, {});
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.saved && compact) ref.current?.reset();
  }, [state, compact]);
  return (
    <form ref={ref} action={formAction} className="space-y-3 rounded-2xl border border-zinc-200 bg-white p-5">
      <label className="block text-sm font-medium">Idea<input name="title" required maxLength={200} defaultValue={idea?.title} placeholder="Working title" className={input} /></label>
      <label className="block text-sm font-medium">Logline<textarea name="logline" rows={2} maxLength={1000} defaultValue={idea?.logline} placeholder="One or two sentences: who, what, why it's interesting" className={input} /></label>
      {!compact && (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm font-medium">Category<input name="category" maxLength={100} defaultValue={idea?.category} className={input} /></label>
            <label className="block text-sm font-medium">Audience<input name="audience" maxLength={500} defaultValue={idea?.audience} className={input} /></label>
          </div>
          <label className="block text-sm font-medium">Tags (comma separated)<input name="tags" defaultValue={idea?.tags.join(", ")} className={input} /></label>
          <label className="block text-sm font-medium">Notes (your own thinking)<textarea name="notes" rows={5} maxLength={10000} defaultValue={idea?.notes} className={input} /></label>
        </>
      )}
      <div className="flex items-center gap-3">
        <button disabled={pending} className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-60">{pending ? "Saving…" : submitLabel}</button>
        {!pending && state.error && <p role="alert" className="text-sm text-red-600">{state.error}</p>}
        {!pending && state.saved && <p role="status" className="text-sm text-green-700">Saved</p>}
      </div>
    </form>
  );
}
