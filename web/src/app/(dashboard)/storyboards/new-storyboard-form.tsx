"use client";

import { useActionState } from "react";
import { createStoryboard } from "./actions";

const input = "rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm outline-none focus:border-zinc-900";

export function NewStoryboardForm({ projects }: { projects: { id: string; name: string }[] }) {
  const [state, action, pending] = useActionState(createStoryboard, {});
  if (projects.length === 0) return <p className="text-sm text-zinc-500">Create a project first.</p>;
  return (
    <form action={action} className="flex flex-wrap items-end gap-3 rounded-2xl border border-zinc-200 bg-white p-4">
      <label className="text-sm font-medium">Project<br />
        <select name="project_id" className={input}>
          {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </label>
      <label className="flex-1 text-sm font-medium">Storyboard title<br />
        <input name="title" required maxLength={200} className={`${input} w-full`} />
      </label>
      <button disabled={pending} className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-60">
        {pending ? "Creating…" : "New storyboard"}
      </button>
      {state.error && <p role="alert" className="w-full text-sm text-red-600">{state.error}</p>}
    </form>
  );
}
