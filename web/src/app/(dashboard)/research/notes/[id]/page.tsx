import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ResearchBadge } from "@/components/research-badge";
import type { Note } from "@/lib/research";
import { researchOptions } from "@/lib/research-options";
import { createClient } from "@/lib/supabase/server";
import { setResearchArchived, updateNote } from "../../actions";
import { NoteForm } from "../../forms";

export default async function NotePage({ params }: PageProps<"/research/notes/[id]">) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const supabase = await createClient();
  const [{ data }, opts] = await Promise.all([supabase.from("research_notes").select("*").eq("id", id).maybeSingle(), researchOptions()]);
  if (!data) notFound();
  const note = data as Note;
  return (
    <div className="max-w-3xl">
      <Link href="/research" className="text-sm text-zinc-500 hover:text-zinc-900">← Research</Link>
      <div className="mb-6 mt-2 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3"><h1 className="text-2xl font-semibold">{note.title}</h1><ResearchBadge /></div>
        <form action={setResearchArchived.bind(null, "research_notes", id, !note.archived_at)}>
          <button className="rounded-lg border border-zinc-300 bg-white px-4 py-2 text-sm">{note.archived_at ? "Restore" : "Archive"}</button>
        </form>
      </div>
      <NoteForm action={updateNote.bind(null, id)} note={note} projects={opts.projects} ideas={opts.ideas} sources={opts.sources} label="Save note" />
    </div>
  );
}
