import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { NewStoryboardForm } from "./new-storyboard-form";

type Row = {
  id: string;
  title: string;
  updated_at: string;
  archived_at: string | null;
  project: { name: string } | null;
  scenes: { count: number }[];
};

export default async function StoryboardsPage({ searchParams }: PageProps<"/storyboards">) {
  const { show } = await searchParams;
  const archived = show === "archived";
  const supabase = await createClient();
  let q = supabase
    .from("storyboards")
    .select("id, title, updated_at, archived_at, project:projects(name), scenes(count)")
    .order("updated_at", { ascending: false });
  q = archived ? q.not("archived_at", "is", null) : q.is("archived_at", null);
  const [{ data }, { data: projects }] = await Promise.all([
    q,
    supabase.from("projects").select("id, name").is("archived_at", null).order("name"),
  ]);
  const rows = (data ?? []) as unknown as Row[];

  return (
    <div className="max-w-5xl">
      <h1 className="text-2xl font-semibold">Storyboards & Scenes</h1>
      <div className="mt-5"><NewStoryboardForm projects={projects ?? []} /></div>
      <div className="mt-6 flex gap-4 text-sm">
        <Link href="/storyboards" className={archived ? "text-zinc-500" : "font-medium"}>Active</Link>
        <Link href="/storyboards?show=archived" className={archived ? "font-medium" : "text-zinc-500"}>Archived</Link>
      </div>
      <div className="mt-3 overflow-hidden rounded-2xl border border-zinc-200 bg-white">
        {rows.length === 0 ? (
          <p className="p-8 text-center text-sm text-zinc-500">{archived ? "No archived storyboards." : "No storyboards yet."}</p>
        ) : (
          <ul className="divide-y divide-zinc-100">
            {rows.map((s) => (
              <li key={s.id}>
                <Link href={`/storyboards/${s.id}`} className="flex items-center justify-between px-5 py-4 hover:bg-zinc-50">
                  <div>
                    <p className="font-medium">{s.title}</p>
                    <p className="text-xs text-zinc-500">{s.project?.name}</p>
                  </div>
                  <p className="text-xs text-zinc-500">{s.scenes?.[0]?.count ?? 0} scenes · updated {new Date(s.updated_at).toLocaleDateString()}</p>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
