import Link from "next/link";
import { IDEA_STATUSES, type Idea, type IdeaStatus } from "@/lib/research";
import { createClient } from "@/lib/supabase/server";
import { createIdea, setIdeaStatus } from "./actions";
import { IdeaForm } from "./idea-form";

const NEXT: Record<IdeaStatus, ("new" | "shortlisted" | "rejected")[]> = {
  new: ["shortlisted", "rejected"], shortlisted: ["new", "rejected"], rejected: ["new"], promoted: [],
};

export default async function IdeasPage({ searchParams }: PageProps<"/ideas">) {
  const { show } = await searchParams;
  const archived = show === "archived";
  const supabase = await createClient();
  let q = supabase.from("ideas").select("*").order("updated_at", { ascending: false });
  q = archived ? q.not("archived_at", "is", null) : q.is("archived_at", null);
  const { data } = await q;
  const ideas = (data ?? []) as Idea[];

  return (
    <div className="max-w-7xl">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Ideas</h1>
        <div className="flex gap-4 text-sm">
          <Link href="/ideas" className={archived ? "text-zinc-500" : "font-medium"}>Board</Link>
          <Link href="/ideas?show=archived" className={archived ? "font-medium" : "text-zinc-500"}>Archived</Link>
        </div>
      </div>
      <p className="mt-1 text-sm text-zinc-500">Original ideas only. Gather supporting facts in <Link href="/research" className="underline">Research</Link>.</p>
      {!archived && <div className="mt-5 max-w-xl"><IdeaForm compact action={createIdea} submitLabel="Add idea" /></div>}
      <div className="mt-6 grid gap-4 lg:grid-cols-4">
        {(Object.keys(IDEA_STATUSES) as IdeaStatus[]).map((status) => {
          const col = ideas.filter((i) => i.status === status);
          return (
            <section key={status} className="rounded-2xl bg-zinc-100 p-3">
              <h2 className="px-1 text-sm font-semibold">{IDEA_STATUSES[status]} <span className="font-normal text-zinc-500">({col.length})</span></h2>
              <ul className="mt-3 space-y-2">
                {col.map((i) => (
                  <li key={i.id} className="rounded-xl border border-zinc-200 bg-white p-3">
                    <Link href={`/ideas/${i.id}`} className="font-medium hover:underline">{i.title}</Link>
                    {i.logline && <p className="mt-1 line-clamp-3 text-xs text-zinc-600">{i.logline}</p>}
                    {i.tags.length > 0 && <p className="mt-1 truncate text-[11px] text-zinc-400">{i.tags.join(" · ")}</p>}
                    {!archived && NEXT[i.status].length > 0 && (
                      <div className="mt-2 flex gap-1">
                        {NEXT[i.status].map((s) => (
                          <form key={s} action={setIdeaStatus.bind(null, i.id, s)}>
                            <button className="rounded border border-zinc-300 px-2 py-0.5 text-[11px] hover:bg-zinc-50">→ {IDEA_STATUSES[s]}</button>
                          </form>
                        ))}
                      </div>
                    )}
                    {i.status === "promoted" && i.project_id && <Link href={`/projects/${i.project_id}`} className="mt-2 block text-[11px] underline">Open project</Link>}
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
