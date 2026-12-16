import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ResearchBadge } from "@/components/research-badge";
import { IDEA_STATUSES, type Idea, NOTE_TYPES, type Note, SOURCE_TYPES, type Source } from "@/lib/research";
import { createClient } from "@/lib/supabase/server";
import { promoteIdea, setIdeaArchived, updateIdea } from "../actions";
import { IdeaForm } from "../idea-form";

export default async function IdeaPage({ params }: PageProps<"/ideas/[id]">) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const supabase = await createClient();
  const [{ data }, { data: sources }, { data: notes }] = await Promise.all([
    supabase.from("ideas").select("*").eq("id", id).maybeSingle(),
    supabase.from("research_sources").select("*").eq("idea_id", id).is("archived_at", null).order("created_at"),
    supabase.from("research_notes").select("*").eq("idea_id", id).is("archived_at", null).order("created_at"),
  ]);
  if (!data) notFound();
  const idea = data as Idea;

  return (
    <div className="max-w-6xl">
      <Link href="/ideas" className="text-sm text-zinc-500 hover:text-zinc-900">← Ideas</Link>
      <div className="mb-6 mt-2 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{idea.title}</h1>
          <p className="text-sm text-zinc-500">{IDEA_STATUSES[idea.status]}{idea.archived_at ? " · archived" : ""}</p>
        </div>
        <form action={setIdeaArchived.bind(null, id, !idea.archived_at)}>
          <button className="rounded-lg border border-zinc-300 bg-white px-4 py-2 text-sm">{idea.archived_at ? "Restore" : "Archive"}</button>
        </form>
      </div>
      <div className="grid gap-8 lg:grid-cols-[1fr_24rem]">
        <IdeaForm action={updateIdea.bind(null, id)} idea={idea} submitLabel="Save idea" />
        <div className="space-y-6">
          {idea.status === "promoted" && idea.project_id ? (
            <Link href={`/projects/${idea.project_id}`} className="block rounded-2xl border border-green-300 bg-green-50 p-4 text-sm text-green-800">Promoted — open the project →</Link>
          ) : idea.status !== "rejected" && !idea.archived_at && (
            <form action={promoteIdea.bind(null, id)} className="space-y-2 rounded-2xl border border-zinc-200 bg-white p-4">
              <p className="text-sm font-semibold">Promote to project</p>
              <p className="text-xs text-zinc-500">Creates a project from this idea; its research moves with it.</p>
              <select name="video_format" className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm">
                <option value="short_vertical_9_16">Short (vertical 9:16)</option>
                <option value="long_horizontal_16_9">Long-form (horizontal 16:9)</option>
              </select>
              <button className="w-full rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white">Create project</button>
            </form>
          )}
          <section>
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Research for this idea</h2>
              <Link href={`/research?idea=${id}`} className="text-xs underline">Add research</Link>
            </div>
            <ul className="mt-2 space-y-2 text-sm">
              {((sources ?? []) as Source[]).map((s) => (
                <li key={s.id} className="rounded-lg border border-sky-200 bg-white p-3">
                  <div className="flex items-center justify-between gap-2"><Link href={`/research/sources/${s.id}`} className="font-medium hover:underline">{s.title}</Link><ResearchBadge /></div>
                  <p className="text-xs text-zinc-500">{SOURCE_TYPES[s.source_type]}{s.author ? ` · ${s.author}` : ""}</p>
                </li>
              ))}
              {((notes ?? []) as Note[]).map((n) => (
                <li key={n.id} className="rounded-lg border border-sky-200 bg-white p-3">
                  <div className="flex items-center justify-between gap-2"><Link href={`/research/notes/${n.id}`} className="font-medium hover:underline">{n.title}</Link><ResearchBadge /></div>
                  <p className="text-xs text-zinc-500">{NOTE_TYPES[n.note_type]}</p>
                </li>
              ))}
              {(sources ?? []).length + (notes ?? []).length === 0 && <li className="text-zinc-500">No research yet.</li>}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
