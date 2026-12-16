import "server-only";
import { type CharacterInfo, describeCharacters } from "@/lib/prompt-fill";
import { createClient } from "@/lib/supabase/server";

type Sb = Awaited<ReturnType<typeof createClient>>;
type SceneVersion = Record<string, unknown> & { character_ids: string[] };

export type SceneContext = {
  values: Record<string, string>;
  /** Versions the prompt is built from, stored with the scene version. */
  context: { style_version_id: string | null; characters: Record<string, string> };
  notInCast: string[];
  missingImages: string[];
  projectId: string;
};

const s = (v: unknown) => (v === null || v === undefined ? "" : String(v));

/** Everything a prompt template can use for one scene version: the scene, its cast members and the project's style. */
export async function sceneContext(supabase: Sb, storyboardId: string, scene: SceneVersion): Promise<SceneContext | null> {
  const { data: board } = await supabase.from("storyboards")
    .select("project:projects(id, style_profile_id)").eq("id", storyboardId).maybeSingle();
  const project = board?.project as unknown as { id: string; style_profile_id: string | null } | null;
  if (!project) return null;
  const ids = scene.character_ids ?? [];
  const [{ data: style }, { data: chars }, { data: cast }] = await Promise.all([
    project.style_profile_id
      ? supabase.from("style_profiles").select("current_version_id, current:style_profile_versions!style_profiles_current_fk(*)").eq("id", project.style_profile_id).maybeSingle()
      : Promise.resolve({ data: null }),
    ids.length
      ? supabase.from("characters").select("id, current_version_id, current:character_versions!characters_current_fk(*)").in("id", ids)
      : Promise.resolve({ data: [] }),
    supabase.from("project_cast").select("character_id").eq("project_id", project.id).is("removed_at", null),
  ]);
  const st = (style?.current ?? null) as unknown as Record<string, unknown> | null;
  const charRows = (chars ?? []) as unknown as { id: string; current_version_id: string; current: CharacterInfo & { reference_asset_ids: string[] } }[];
  const ordered = ids.map((id) => charRows.find((c) => c.id === id)).filter((c): c is (typeof charRows)[number] => Boolean(c));
  const castIds = new Set((cast ?? []).map((c) => c.character_id as string));

  return {
    projectId: project.id,
    values: {
      scene_title: s(scene.title),
      scene_description: s(scene.description),
      script_text: s(scene.script_reference),
      background: s(scene.background),
      visual_instructions: s(scene.visual_instructions),
      shot_size: s(scene.shot_size),
      camera_angle: s(scene.camera_angle),
      camera_movement: s(scene.camera_movement),
      camera_notes: s(scene.camera_instructions),
      lighting: [s(scene.lighting_preset), s(scene.lighting)].filter(Boolean).join(", "),
      colour_palette: s(scene.colour_palette),
      aspect_ratio: s(scene.aspect_ratio),
      duration: s(scene.duration_seconds),
      characters: describeCharacters(ordered.map((c) => c.current)),
      character_names: ordered.map((c) => c.current.name).join(", "),
      style_name: s(st?.name),
      style_visual: s(st?.visual_style),
      style_camera: s(st?.camera_and_motion),
      style_lighting: s(st?.lighting_and_colour),
      style_summary: s(st?.summary),
    },
    context: {
      style_version_id: (style?.current_version_id as string | undefined) ?? null,
      characters: Object.fromEntries(ordered.map((c) => [c.id, c.current_version_id])),
    },
    notInCast: ordered.filter((c) => !castIds.has(c.id)).map((c) => c.current.name),
    missingImages: ordered.filter((c) => !(c.current.reference_asset_ids ?? []).length).map((c) => c.current.name),
  };
}
