"use client";

import { useActionState } from "react";
import { PROJECT_STATUSES, VIDEO_FORMATS, type Project } from "@/lib/projects";
import type { FormState } from "./actions";

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;

const input = "mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm outline-none focus:border-zinc-900";

function Field({ label, name, error, children }: { label: string; name: string; error?: string; children: React.ReactNode }) {
  return (
    <label className="block" htmlFor={name}>
      <span className="text-sm font-medium">{label}</span>
      {children}
      {error && <span className="mt-1 block text-xs text-red-600">{error}</span>}
    </label>
  );
}

export function ProjectForm({ action, project, submitLabel }: { action: Action; project?: Project; submitLabel: string }) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(action, {});
  const fe = state.fieldErrors ?? {};
  const statuses = Object.entries(PROJECT_STATUSES).filter(([k]) => k !== "archived");

  return (
    <form action={formAction} className="max-w-2xl space-y-5 rounded-2xl border border-zinc-200 bg-white p-6">
      <Field label="Project name" name="name" error={fe.name}>
        <input id="name" name="name" required maxLength={200} defaultValue={project?.name} className={input} />
      </Field>
      <Field label="Description" name="description" error={fe.description}>
        <textarea id="description" name="description" rows={3} maxLength={5000} defaultValue={project?.description} className={input} />
      </Field>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Video format" name="video_format" error={fe.video_format}>
          <select id="video_format" name="video_format" defaultValue={project?.video_format ?? "short_vertical_9_16"} className={input}>
            {Object.entries(VIDEO_FORMATS).map(([v, l]) => (
              <option key={v} value={v}>{l}</option>
            ))}
          </select>
        </Field>
        {project?.status !== "archived" && (
          <Field label="Production status" name="status" error={fe.status}>
            <select id="status" name="status" defaultValue={project?.status ?? "idea"} className={input}>
              {statuses.map(([v, l]) => (
                <option key={v} value={v}>{l}</option>
              ))}
            </select>
          </Field>
        )}
        {project?.status === "archived" && <input type="hidden" name="status" value="archived" />}
        <Field label="Target duration (seconds)" name="target_duration_seconds" error={fe.target_duration_seconds}>
          <input id="target_duration_seconds" name="target_duration_seconds" type="number" min={1} max={14400}
            defaultValue={project?.target_duration_seconds ?? ""} className={input} />
        </Field>
        <Field label="Language" name="language" error={fe.language}>
          <input id="language" name="language" maxLength={35} defaultValue={project?.language ?? "en"} className={input} />
        </Field>
        <Field label="Content category" name="content_category" error={fe.content_category}>
          <input id="content_category" name="content_category" maxLength={120} defaultValue={project?.content_category} className={input} />
        </Field>
        <Field label="Budget allocation (USD)" name="budget_allocation_usd" error={fe.budget_allocation_usd}>
          <input id="budget_allocation_usd" name="budget_allocation_usd" type="number" min={0} step="0.01"
            defaultValue={project?.budget_allocation_usd ?? ""} className={input} />
        </Field>
      </div>
      <Field label="Target audience" name="target_audience" error={fe.target_audience}>
        <input id="target_audience" name="target_audience" maxLength={500} defaultValue={project?.target_audience} className={input} />
      </Field>
      <p className="text-xs text-zinc-500">
        Style profiles and characters are linked from checkpoint 1b. Budgets are enforced from checkpoint 1c.
      </p>
      <div className="flex items-center gap-3">
        <button type="submit" disabled={pending} className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-60">
          {pending ? "Saving…" : submitLabel}
        </button>
        {state.error && <p role="alert" className="text-sm text-red-600">{state.error}</p>}
        {state.saved && !pending && <p role="status" className="text-sm text-green-700">Saved</p>}
      </div>
    </form>
  );
}
