import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { SCENE_STATUSES } from "@/lib/scenes";
import { createClient } from "@/lib/supabase/server";
import { addScene, duplicateScene, moveScene, setSceneArchived, setStoryboardArchived } from "../actions";

type Scene = {
  id: string;
  position: number;
  status: keyof typeof SCENE_STATUSES;
  archived_at: string | null;
  current: { title: string; description: string; duration_seconds: string | null; version_number: number } | null;
};

export default async function StoryboardPage({ params }: PageProps<"/storyboards/[id]">) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const supabase = await createClient();
  const [{ data: board }, { data }] = await Promise.all([
    supabase.from("storyboards").select("id, title, notes, archived_at, project:projects(id, name)").eq("id", id).maybeSingle(),
    supabase
      .from("scenes")
      .select("id, position, status, archived_at, current:scene_versions!scenes_current_fk(title, description, duration_seconds, version_number)")
      .eq("storyboard_id", id)
      .order("position"),
  ]);
  if (!board) notFound();
  const scenes = (data ?? []) as unknown as Scene[];
  const active = scenes.filter((s) => !s.archived_at);
  const archived = scenes.filter((s) => s.archived_at);
  const total = active.reduce((sum, s) => sum + Number(s.current?.duration_seconds ?? 0), 0);
  const project = board.project as unknown as { id: string; name: string } | null;
  const btn = "rounded border border-zinc-300 px-2 py-1 text-xs hover:bg-zinc-50 disabled:opacity-30";

  return (
    <div className="max-w-5xl">
      <Link href="/storyboards" className="text-sm text-zinc-500 hover:text-zinc-900">← Storyboards</Link>
      <div className="mb-6 mt-2 flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-semibold">{board.title}</h1>
          <p className="text-sm text-zinc-500">
            {project && <Link href={`/projects/${project.id}`} className="underline">{project.name}</Link>} · {active.length} scenes · {total.toFixed(1)}s total
            {board.archived_at ? " · archived" : ""}
          </p>
        </div>
        <div className="flex gap-2">
          <form action={addScene.bind(null, id)}>
            <button className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white">Add scene</button>
          </form>
          <form action={setStoryboardArchived.bind(null, id, !board.archived_at)}>
            <button className="rounded-lg border border-zinc-300 bg-white px-4 py-2 text-sm">{board.archived_at ? "Restore" : "Archive"}</button>
          </form>
        </div>
      </div>

      <ol className="space-y-2">
        {active.map((s, i) => (
          <li key={s.id} className="flex items-center gap-4 rounded-2xl border border-zinc-200 bg-white p-4">
            <span className="w-8 text-center text-lg font-semibold text-zinc-400">{i + 1}</span>
            <Link href={`/storyboards/${id}/scenes/${s.id}`} className="min-w-0 flex-1">
              <p className="truncate font-medium hover:underline">{s.current?.title}</p>
              <p className="truncate text-xs text-zinc-500">{s.current?.description || "No description"}</p>
            </Link>
            <div className="text-right text-xs text-zinc-500">
              <p>{SCENE_STATUSES[s.status]}</p>
              <p>v{s.current?.version_number}{s.current?.duration_seconds ? ` · ${Number(s.current.duration_seconds)}s` : ""}</p>
            </div>
            <div className="flex gap-1">
              <form action={moveScene.bind(null, id, s.id, "up")}><button disabled={i === 0} className={btn} aria-label="Move up">↑</button></form>
              <form action={moveScene.bind(null, id, s.id, "down")}><button disabled={i === active.length - 1} className={btn} aria-label="Move down">↓</button></form>
              <form action={duplicateScene.bind(null, id, s.id)}><button className={btn}>Duplicate</button></form>
              <form action={setSceneArchived.bind(null, id, s.id, true)}><button className={btn}>Archive</button></form>
            </div>
          </li>
        ))}
        {active.length === 0 && (
          <li className="rounded-2xl border border-dashed border-zinc-300 bg-white p-8 text-center text-sm text-zinc-500">No scenes yet.</li>
        )}
      </ol>

      {archived.length > 0 && (
        <section className="mt-8">
          <h2 className="text-sm font-semibold text-zinc-500">Archived scenes</h2>
          <ul className="mt-2 space-y-1 text-sm">
            {archived.map((s) => (
              <li key={s.id} className="flex items-center justify-between rounded-lg border border-zinc-200 bg-white px-4 py-2">
                <Link href={`/storyboards/${id}/scenes/${s.id}`} className="text-zinc-600 hover:underline">{s.current?.title}</Link>
                <form action={setSceneArchived.bind(null, id, s.id, false)}><button className={btn}>Restore</button></form>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
