import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ResearchBadge } from "@/components/research-badge";
import type { Source } from "@/lib/research";
import { researchOptions } from "@/lib/research-options";
import { createClient } from "@/lib/supabase/server";
import { setResearchArchived, updateSource } from "../../actions";
import { SourceForm } from "../../forms";

export default async function SourcePage({ params }: PageProps<"/research/sources/[id]">) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const supabase = await createClient();
  const [{ data }, opts] = await Promise.all([supabase.from("research_sources").select("*").eq("id", id).maybeSingle(), researchOptions()]);
  if (!data) notFound();
  const source = data as Source;
  return (
    <div className="max-w-3xl">
      <Link href="/research" className="text-sm text-zinc-500 hover:text-zinc-900">← Research</Link>
      <div className="mb-6 mt-2 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3"><h1 className="text-2xl font-semibold">{source.title}</h1><ResearchBadge /></div>
        <form action={setResearchArchived.bind(null, "research_sources", id, !source.archived_at)}>
          <button className="rounded-lg border border-zinc-300 bg-white px-4 py-2 text-sm">{source.archived_at ? "Restore" : "Archive"}</button>
        </form>
      </div>
      {source.url && <p className="mb-4 text-sm"><a href={source.url} target="_blank" rel="noopener noreferrer nofollow" className="break-all underline">{source.url}</a></p>}
      <SourceForm action={updateSource.bind(null, id)} source={source} projects={opts.projects} ideas={opts.ideas} label="Save source" />
    </div>
  );
}
