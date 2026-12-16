// Fills {placeholders} in a prompt template from scene, cast and style data. No imports, so Node's test runner can load it.

export const PROMPT_VARIABLES: Record<string, string> = {
  scene_title: "Scene title",
  scene_description: "Scene description",
  script_text: "Narration and dialogue of the scene",
  background: "Background / environment",
  visual_instructions: "Visual instructions",
  shot_size: "Shot size",
  camera_angle: "Camera angle",
  camera_movement: "Camera movement",
  camera_notes: "Other camera notes",
  lighting: "Lighting preset and notes",
  colour_palette: "Scene colour palette",
  aspect_ratio: "Aspect ratio",
  duration: "Duration in seconds",
  characters: "Each character in the scene: name, appearance, clothing, colours",
  character_names: "Names of the characters in the scene",
  style_name: "Style profile name",
  style_visual: "Style: visual and animation style",
  style_camera: "Style: camera and motion",
  style_lighting: "Style: lighting and colour",
  style_summary: "Style: summary",
};

export type FillResult = { text: string; empty: string[]; unknown: string[] };

/** Replaces known variables that have a value; leaves the rest in place and reports them. */
export function fillPrompt(body: string, values: Record<string, string>): FillResult {
  const empty = new Set<string>();
  const unknown = new Set<string>();
  const text = body.replace(/\{([a-z_][a-z0-9_]{0,40})\}/gi, (whole, name: string) => {
    const key = name.toLowerCase();
    if (!(key in PROMPT_VARIABLES)) { unknown.add(name); return whole; }
    const v = (values[key] ?? "").trim();
    if (!v) { empty.add(key); return whole; }
    return v;
  });
  return { text, empty: [...empty], unknown: [...unknown] };
}

export type CharacterInfo = { name: string; physical_appearance?: string; clothing?: string; colour_details?: string; instructions?: string };

export function describeCharacters(chars: CharacterInfo[]): string {
  return chars
    .map((c) => [c.name, c.physical_appearance, c.clothing && `wearing ${c.clothing}`, c.colour_details && `colours: ${c.colour_details}`, c.instructions]
      .filter((x) => x && String(x).trim()).join(", "))
    .join("; ");
}
