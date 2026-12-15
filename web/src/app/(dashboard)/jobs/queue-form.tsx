"use client";

import { useActionState } from "react";
import { type QueueState, queueDummyJob } from "./actions";

const input = "mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm";

export function QueueForm({ projects }: { projects: { id: string; name: string }[] }) {
  const [state, action, pending] = useActionState<QueueState, FormData>(queueDummyJob, {});
  if (projects.length === 0) return <p className="text-sm text-zinc-500">Create a project first.</p>;
  return (
    <form action={action} className="space-y-3 rounded-2xl border border-zinc-200 bg-white p-5">
      <p className="text-sm font-semibold">Queue a test job (dummy provider: no network, no real money)</p>
      <div className="grid gap-3 sm:grid-cols-4">
        <label className="text-sm">Project
          <select name="project_id" className={input}>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
        </label>
        <label className="text-sm">Label<input name="label" required maxLength={100} placeholder="e.g. Test 1" className={input} /></label>
        <label className="text-sm">Duration (seconds)<input name="seconds" type="number" min={1} max={600} defaultValue={20} className={input} /></label>
        <label className="text-sm">Fail first N attempts<input name="fail_attempts" type="number" min={0} max={5} defaultValue={0} className={input} /></label>
      </div>
      <div className="flex items-center gap-3">
        <button disabled={pending} className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-60">{pending ? "Queuing…" : "Queue job"}</button>
        {!pending && state.error && <p role="alert" className="text-sm text-red-600">{state.error}</p>}
        {!pending && state.message && <p role="status" className="text-sm text-green-700">{state.message}</p>}
      </div>
    </form>
  );
}
