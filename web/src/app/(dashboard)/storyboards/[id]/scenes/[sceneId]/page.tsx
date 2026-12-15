import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { VersionForm } from "@/components/version-form";
import { VersionHistory } from "@/components/version-history";
import { SCENE_FIELDS, SCENE_HISTORY_FIELDS, SCENE_STATUSES } from "@/lib/scenes";
import { createClient } from "@/lib/supabase/server";
import type { VersionRow } from "@/lib/versions";
import { restoreScene, saveScene, setSceneStatus } from "../../../actions";

type CharacterOption = { id: string; current: { name: string } | null };

export default async function ScenePage({ params, searchParams }: PageProps<"/storyboards/[id]/scenes/[sceneId]">) {
  const { id, sceneId } = await params;
  const { v } = await searchParams;
  if (!z.uuid().safeParse(id).success || !z.uuid().safeParse(sceneId).success) notFound();
  const supabase = await createClient();
  const [{ data: scene }, { data: versions }, { data: chars }] = await Promise.all([
    supabase.from("scenes").select("id, storyboard_id, position, status, current_version_id, archived_at").eq("id", sceneId).eq("storyboard_id", id).maybeSingle(),
    supabase.from("scene_versions").select("*").eq("scene_id", sceneId).order("version_number", { ascending: false }),
    supabase.from("characters").select("id, current:character_versions!characters_current_fk(name)").is("archived_at", null),
  ]);
  if (!scene) notFound();
  const all = (versions ?? []) as VersionRow[];
  const current = all.find((x) => x.id === scene.current_version_id) ?? all[0];
  const characters = (chars ?? []) as unknown as CharacterOption[];
  const names = new Map(characters.map((c) => [c.id, c.current?.name ?? "Unnamed"]));
  const chosen = new Set((current?.character_ids as string[] | undefined) ?? []);
  // Show character names instead of ids in the history.
  const readable = all.map((row) => ({
    ...row,
    character_ids: ((row.character_ids as string[]) ?? []).map((c) => names.get(c) ?? "Archived character"),
  }));

  return (
    <div className="max-w-6xl">
      <Link href={`/storyboards/${id}`} className="text-sm text-zinc-500 hover:text-zinc-900">← Storyboard</Link>
      <div className="mb-6 mt-2 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{String(current?.title ?? "Scene")}</h1>
          <p className="text-sm text-zinc-500">Version {current?.version_number}{scene.archived_at ? " · archived" : ""}</p>
        </div>
        <form action={setSceneStatus.bind(null, id, sceneId)} className="flex items-center gap-2">
          <select name="status" defaultValue={scene.status} className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm">
            {Object.entries(SCENE_STATUSES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <button className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm">Set status</button>
        </form>
      </div>
      <div className="grid gap-8 lg:grid-cols-[1fr_22rem]">
        <VersionForm key={current?.id} action={saveScene.bind(null, id, sceneId)} fields={SCENE_FIELDS} values={current ?? {}} submitLabel="Save as new version">
          <fieldset>
            <legend className="text-sm font-medium">Characters in this scene</legend>
            <div className="mt-2 flex flex-wrap gap-3">
              {characters.map((c) => (
                <label key={c.id} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" name="character_ids" value={c.id} defaultChecked={chosen.has(c.id)} />
                  {c.current?.name}
                </label>
              ))}
              {characters.length === 0 && <p className="text-sm text-zinc-500">No characters yet.</p>}
            </div>
          </fieldset>
        </VersionForm>
        <VersionHistory
          versions={readable}
          currentId={scene.current_version_id}
          fields={SCENE_HISTORY_FIELDS}
          baseHref={`/storyboards/${id}/scenes/${sceneId}`}
          viewing={v ? Number(v) : undefined}
          restore={restoreScene.bind(null, id, sceneId)}
        />
      </div>
    </div>
  );
}
