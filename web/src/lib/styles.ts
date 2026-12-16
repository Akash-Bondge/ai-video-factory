import type { Field } from "@/lib/versions";

export const STYLE_FIELDS: Field[] = [
  { key: "name", label: "Name" },
  { key: "summary", label: "Summary", long: true },
  { key: "visual_style", label: "Visual and animation style", long: true },
  { key: "camera_and_motion", label: "Camera and motion", long: true },
  { key: "lighting_and_colour", label: "Lighting and colour", long: true },
  { key: "pacing_and_editing", label: "Pacing, transitions and editing", long: true },
  { key: "audio_and_narration", label: "Narration, voice, music and sound", long: true },
];

/** Manual reference analysis fields (spec §6), in the order they appear on screen. */
export const ANALYSIS_FIELDS = [
  { key: "storytelling", label: "Storytelling structure" },
  { key: "composition", label: "Scene composition and backgrounds" },
  { key: "characters", label: "Character appearance and consistency" },
  { key: "camera", label: "Camera angles and movement" },
  { key: "animation_style", label: "Animation style" },
  { key: "transitions", label: "Transitions" },
  { key: "lighting", label: "Lighting" },
  { key: "colour", label: "Colour palette" },
  { key: "environments", label: "Background environments" },
  { key: "narration_voice", label: "Narration and voice" },
  { key: "music_sfx", label: "Music and sound effects" },
  { key: "pacing", label: "Pacing and editing" },
  { key: "notes", label: "Other notes" },
] as const;

export type Technical = {
  duration_seconds: number; width: number; height: number; aspect_ratio: string; orientation: string;
  frame_rate: number | null; has_audio: boolean;
  pacing: { shots: number; average_shot_seconds: number | null; shortest_shot_seconds: number | null;
            longest_shot_seconds: number | null; cuts_per_minute: number | null; cut_times: number[] };
  palette: { hex: string; share: number }[];
};

/** Turn an analysis into style profile text (owner edits it afterwards). */
export function styleFromAnalysis(a: Record<string, string>, t: Technical | null, title: string): Record<string, string> {
  const join = (...parts: (string | number | false | null | undefined)[]) => parts.filter(Boolean).join("\n");
  const facts = t
    ? `Measured: ${t.aspect_ratio} ${t.orientation}, ${t.pacing.shots} shots in ${t.duration_seconds}s ` +
      `(average ${t.pacing.average_shot_seconds ?? "?"}s per shot, ${t.pacing.cuts_per_minute ?? "?"} cuts per minute).`
    : "";
  return {
    name: `Style from “${title}”`.slice(0, 200),
    summary: join(facts, a.storytelling && `Story: ${a.storytelling}`, a.notes),
    visual_style: join(a.animation_style, a.composition, a.characters && `Characters: ${a.characters}`, a.environments && `Environments: ${a.environments}`),
    camera_and_motion: a.camera ?? "",
    lighting_and_colour: join(a.lighting, a.colour, t && `Measured palette: ${t.palette.map((p) => p.hex).join(", ")}`),
    pacing_and_editing: join(a.pacing, a.transitions && `Transitions: ${a.transitions}`,
      t?.pacing.average_shot_seconds && `Target about ${t.pacing.average_shot_seconds}s per shot.`),
    audio_and_narration: join(a.narration_voice, a.music_sfx),
  };
}
