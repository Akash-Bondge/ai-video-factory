import type { Field } from "@/lib/versions";

export const SCENE_STATUSES = {
  draft: "Draft",
  ready_for_generation: "Ready for generation",
  generating: "Generating",
  generated: "Generated",
  needs_changes: "Needs changes",
  final: "Final",
} as const;

export const SCENE_FIELDS: Field[] = [
  { key: "title", label: "Scene title" },
  { key: "script_reference", label: "Script reference", long: true },
  { key: "description", label: "Scene description", long: true },
  { key: "background", label: "Background / environment", long: true },
  { key: "visual_instructions", label: "Visual instructions", long: true },
  { key: "camera_instructions", label: "Camera instructions", long: true },
  { key: "lighting", label: "Lighting" },
  { key: "colour_palette", label: "Colour palette" },
  { key: "duration_seconds", label: "Duration (seconds)", type: "number" },
  { key: "aspect_ratio", label: "Aspect ratio", type: "select", options: ["9:16", "16:9"] },
  { key: "generation_prompt", label: "Generation prompt", long: true },
];

/** Fields compared in the version history (characters are stored as ids). */
export const SCENE_HISTORY_FIELDS: Field[] = [...SCENE_FIELDS, { key: "character_ids", label: "Characters" }];
