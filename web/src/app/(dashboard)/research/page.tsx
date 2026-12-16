import Link from "next/link";
import { z } from "zod";
import { ResearchBadge } from "@/components/research-badge";
import { NOTE_TYPES, type Note, SOURCE_TYPES, type Source } from "@/lib/research";
import { researchOptions } from "@/lib/research-options";
import { createClient } from "@/lib/supabase/server";
import { createNote, createSource } from "./actions";
import { NoteForm, SourceForm } from "./forms";

export default async function ResearchPage({ searchParams }: PageProps<"/research">) {
  const sp = await searchParams;
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  const project = z.uuid().safeParse(sp.project).success ? str(sp.project) : "";
  const idea = z.uuid().safeParse(sp.idea).success ? str(sp.idea) : "";
  const tag = /^[\w -]{1,40}$/.test(str(sp.tag)) ? str(sp.tag) : "";
  const add = str(sp.add);
  const archived = sp.show === "archived";

  const supabase = await createClient();
  let sq = supabase.from("research_sources").select("*").order("created_at", { ascending: false });
  let nq = supabase.from("research_notes").select("*").order("created_at", { ascending: false });
  for (const [col, val] of [["project_id", project], ["idea_id", idea]] as const) {
    if (val) { sq = sq.eq(col, val); nq = nq.eq(col, val); }
  }
  if (tag) { sq = sq.contains("tags", [tag]); nq = nq.contains("tags", [tag]); }
  sq = archived ? sq.not("archived_at", "is", null) : sq.is("archived_at", null);
  nq = archived ? nq.not("archived_at", "is", null) : nq.is("archived_at", null);
  const [{ data: sources }, { data: notes }, opts] = await Promise.all([sq, nq, researchOptions()]);
  const defaults = { project_id: project || undefined, idea_id: idea || undefined };
  const keep = new URLSearchParams(Object.entries({ project, idea, tag }).filter(([, v]) => v)).toString();

  return (
    <div className="max-w-6xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3"><h1 className="text-2xl font-semibold">Research</h1><ResearchBadge /></div>
        <div className="flex gap-2">
          <Link href={`/research?${keep}&add=source`} className="rounded-lg bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white">Add source</Link>
          <Link href={`/research?${keep}&add=note`} className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm">Add note</Link>
        </div>
      </div>
      <p className="mt-1 text-sm text-zinc-500">Other people&apos;s material, kept apart from your original story and script. Use it for facts and understanding — never copy it.</p>

      <form className="mt-4 flex flex-wrap items-end gap-2 text-sm">
        <label>Project<br />
          <select name="project" defaultValue={project} className="rounded-lg border border-zinc-300 bg-white px-2 py-1.5">
            <option value="">All</option>{opts.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <label>Idea<br />
          <select name="idea" defaultValue={idea} className="rounded-lg border border-zinc-300 bg-white px-2 py-1.5">
            <option value="">All</option>{opts.ideas.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
          </select>
        </label>
        <label>Tag<br /><input name="tag" defaultValue={tag} className="rounded-lg border border-zinc-300 bg-white px-2 py-1.5" /></label>
        <button className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5">Filter</button>
        <Link href={archived ? "/research" : "/research?show=archived"} className="ml-auto text-zinc-500 underline">{archived ? "Show active" : "Show archived"}</Link>
      </form>

      {add === "source" && <div className="mt-5"><SourceForm action={createSource} projects={opts.projects} ideas={opts.ideas} defaults={defaults} label="Save source" /></div>}
      {add === "note" && <div className="mt-5"><NoteForm action={createNote} projects={opts.projects} ideas={opts.ideas} sources={opts.sources} defaults={defaults} label="Save note" /></div>}

      <div className="mt-6 grid gap-8 lg:grid-cols-2">
        <section>
          <h2 className="text-sm font-semibold">Sources ({(sources ?? []).length})</h2>
          <ul className="mt-2 space-y-2">
            {((sources ?? []) as Source[]).map((s) => (
              <li key={s.id} className="rounded-xl border border-sky-200 bg-white p-3 text-sm">
                <Link href={`/research/sources/${s.id}`} className="font-medium hover:underline">{s.title}</Link>
                <p className="text-xs text-zinc-500">{SOURCE_TYPES[s.source_type]}{s.author ? ` · ${s.author}` : ""}{s.reliability ? ` · reliability ${s.reliability}/5` : ""}</p>
                {s.summary && <p className="mt-1 line-clamp-2 text-xs text-zinc-600">{s.summary}</p>}
                {s.tags.length > 0 && <p className="mt-1 text-[11px] text-zinc-400">{s.tags.join(" · ")}</p>}
              </li>
            ))}
            {(sources ?? []).length === 0 && <li className="text-sm text-zinc-500">No sources.</li>}
          </ul>
        </section>
        <section>
          <h2 className="text-sm font-semibold">Notes ({(notes ?? []).length})</h2>
          <ul className="mt-2 space-y-2">
            {((notes ?? []) as Note[]).map((n) => (
              <li key={n.id} className="rounded-xl border border-sky-200 bg-white p-3 text-sm">
                <Link href={`/research/notes/${n.id}`} className="font-medium hover:underline">{n.title}</Link>
                <p className="text-xs text-zinc-500">{NOTE_TYPES[n.note_type]}{n.source_ids.length ? ` · ${n.source_ids.length} source(s)` : ""}</p>
                {n.body && <p className="mt-1 line-clamp-2 text-xs text-zinc-600">{n.body}</p>}
              </li>
            ))}
            {(notes ?? []).length === 0 && <li className="text-sm text-zinc-500">No notes.</li>}
          </ul>
        </section>
      </div>
    </div>
  );
}
