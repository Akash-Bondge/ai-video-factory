"use client";

import { useActionState } from "react";
import { NOTE_TYPES, type Note, SOURCE_TYPES, type Source } from "@/lib/research";
import type { FormState } from "./actions";

type Action = (p: FormState, f: FormData) => Promise<FormState>;
type Option = { id: string; name: string };
const input = "mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm outline-none focus:border-zinc-900";

function Links({ projects, ideas, projectId, ideaId }: { projects: Option[]; ideas: Option[]; projectId?: string | null; ideaId?: string | null }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="block text-sm">Project
        <select name="project_id" defaultValue={projectId ?? ""} className={input}>
          <option value="">— none —</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </label>
      <label className="block text-sm">Idea
        <select name="idea_id" defaultValue={ideaId ?? ""} className={input}>
          <option value="">— none —</option>{ideas.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
        </select>
      </label>
    </div>
  );
}

function Footer({ state, pending, label }: { state: FormState; pending: boolean; label: string }) {
  return (
    <div className="flex items-center gap-3">
      <button disabled={pending} className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-60">{pending ? "Saving…" : label}</button>
      {!pending && state.error && <p role="alert" className="text-sm text-red-600">{state.error}</p>}
      {!pending && state.saved && <p role="status" className="text-sm text-green-700">Saved</p>}
    </div>
  );
}

export function SourceForm({ action, source, projects, ideas, defaults, label }: {
  action: Action; source?: Source; projects: Option[]; ideas: Option[]; defaults?: { project_id?: string; idea_id?: string }; label: string;
}) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(action, {});
  return (
    <form action={formAction} className="space-y-3 rounded-2xl border border-sky-200 bg-white p-5">
      <div className="grid gap-3 sm:grid-cols-[1fr_10rem]">
        <label className="block text-sm font-medium">Title<input name="title" required maxLength={300} defaultValue={source?.title} className={input} /></label>
        <label className="block text-sm font-medium">Type
          <select name="source_type" defaultValue={source?.source_type ?? "article"} className={input}>
            {Object.entries(SOURCE_TYPES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
      </div>
      <label className="block text-sm">Link<input name="url" type="url" defaultValue={source?.url ?? ""} placeholder="https://…" className={input} /></label>
      <div className="grid gap-3 sm:grid-cols-4">
        <label className="block text-sm sm:col-span-2">Author / publisher<input name="author" defaultValue={source?.author} className={input} /></label>
        <label className="block text-sm">Published<input name="published_on" type="date" defaultValue={source?.published_on ?? ""} className={input} /></label>
        <label className="block text-sm">Accessed<input name="accessed_on" type="date" defaultValue={source?.accessed_on ?? ""} className={input} /></label>
      </div>
      <label className="block text-sm">Summary <span className="text-zinc-500">(in your own words — never paste the source)</span><textarea name="summary" rows={4} defaultValue={source?.summary} className={input} /></label>
      <label className="block text-sm">Key facts<textarea name="key_facts" rows={3} defaultValue={source?.key_facts} className={input} /></label>
      <label className="block text-sm">Usage and licence notes<textarea name="usage_notes" rows={2} defaultValue={source?.usage_notes} placeholder="e.g. facts only; do not show footage" className={input} /></label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm">Reliability
          <select name="reliability" defaultValue={source?.reliability ?? ""} className={input}>
            <option value="">Not rated</option>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n} / 5</option>)}
          </select>
        </label>
        <label className="block text-sm">Tags<input name="tags" defaultValue={source?.tags.join(", ")} className={input} /></label>
      </div>
      <Links projects={projects} ideas={ideas} projectId={source?.project_id ?? defaults?.project_id} ideaId={source?.idea_id ?? defaults?.idea_id} />
      <Footer state={state} pending={pending} label={label} />
    </form>
  );
}

export function NoteForm({ action, note, projects, ideas, sources, defaults, label }: {
  action: Action; note?: Note; projects: Option[]; ideas: Option[]; sources: Option[]; defaults?: { project_id?: string; idea_id?: string }; label: string;
}) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(action, {});
  const linked = new Set(note?.source_ids ?? []);
  return (
    <form action={formAction} className="space-y-3 rounded-2xl border border-sky-200 bg-white p-5">
      <div className="grid gap-3 sm:grid-cols-[1fr_14rem]">
        <label className="block text-sm font-medium">Title<input name="title" required maxLength={300} defaultValue={note?.title} className={input} /></label>
        <label className="block text-sm font-medium">Type
          <select name="note_type" defaultValue={note?.note_type ?? "topic"} className={input}>
            {Object.entries(NOTE_TYPES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
      </div>
      <label className="block text-sm">Notes<textarea name="body" rows={8} defaultValue={note?.body} className={input} /></label>
      <label className="block text-sm">Tags<input name="tags" defaultValue={note?.tags.join(", ")} className={input} /></label>
      {sources.length > 0 && (
        <fieldset>
          <legend className="text-sm">Based on sources</legend>
          <div className="mt-1 max-h-40 space-y-1 overflow-y-auto rounded-lg border border-zinc-200 p-2">
            {sources.map((s) => (
              <label key={s.id} className="flex items-center gap-2 text-sm"><input type="checkbox" name="source_ids" value={s.id} defaultChecked={linked.has(s.id)} />{s.name}</label>
            ))}
          </div>
        </fieldset>
      )}
      <Links projects={projects} ideas={ideas} projectId={note?.project_id ?? defaults?.project_id} ideaId={note?.idea_id ?? defaults?.idea_id} />
      <Footer state={state} pending={pending} label={label} />
    </form>
  );
}
