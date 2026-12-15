"use client";

import { useActionState } from "react";
import type { Field } from "@/lib/versions";

export type SaveState = { error?: string; saved?: number };
type Action = (prev: SaveState, form: FormData) => Promise<SaveState>;
const input = "mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm outline-none focus:border-zinc-900";

/** Edits the current version's content; submitting saves a brand-new version. */
export function VersionForm({
  action, fields, values, submitLabel, children,
}: {
  action: Action;
  fields: Field[];
  values: Record<string, unknown>;
  submitLabel: string;
  children?: React.ReactNode;
}) {
  const [state, formAction, pending] = useActionState<SaveState, FormData>(action, {});
  return (
    <form action={formAction} className="space-y-4 rounded-2xl border border-zinc-200 bg-white p-5">
      {fields.map((f) => (
        <label key={f.key} className="block text-sm font-medium">
          {f.label}
          {f.type === "select" ? (
            <select name={f.key} defaultValue={String(values[f.key] ?? f.options?.[0] ?? "")} className={input}>
              {f.options?.map((o) => <option key={o} value={o}>{o}</option>)}
            </select>
          ) : f.long ? (
            <textarea name={f.key} rows={3} defaultValue={String(values[f.key] ?? "")} className={input} />
          ) : (
            <input
              name={f.key}
              type={f.type === "number" ? "number" : "text"}
              step={f.type === "number" ? "0.1" : undefined}
              defaultValue={values[f.key] === null || values[f.key] === undefined ? "" : String(values[f.key])}
              className={input}
            />
          )}
        </label>
      ))}
      {children}
      <label className="block text-sm font-medium">
        What changed? <span className="font-normal text-zinc-500">(optional note for the history)</span>
        <input name="change_note" maxLength={500} className={input} />
      </label>
      <div className="flex items-center gap-3">
        <button disabled={pending} className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-60">
          {pending ? "Saving…" : submitLabel}
        </button>
        {!pending && state.error && <p role="alert" className="text-sm text-red-600">{state.error}</p>}
        {!pending && state.saved && <p role="status" className="text-sm text-green-700">Saved as version {state.saved}</p>}
      </div>
    </form>
  );
}
