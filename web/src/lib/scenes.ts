import type { Field } from "@/lib/versions";

export const SCENE_STATUSES = {
  draft: "Draft",
  ready_for_generation: "Ready for generation",
  generating: "Generating",
  generated: "Generated",
  needs_changes: "Needs changes",
  final: "Final",
} as const;

export const PRODUCTION_APPROACHES: Record<string, string> = {
  "": "Not planned yet",
  stills_and_motion: "Still images with motion (pan, zoom, parallax)",
  video_clip: "Generated video clip",
  no_visuals: "No new visuals (title card, reused shot)",
};

export const SCENE_FIELDS: Field[] = [
  { key: "title", label: "Scene title" },
  { key: "script_reference", label: "Script reference", long: true },
  { key: "description", label: "Scene description", long: true },
  { key: "background", label: "Background / environment", long: true },
  { key: "visual_instructions", label: "Visual instructions", long: true },
  { key: "shot_size", label: "Shot size", type: "suggest", section: "Camera and lighting",
    options: ["Extreme wide", "Wide", "Full", "Medium", "Medium close-up", "Close-up", "Extreme close-up", "Insert / detail"] },
  { key: "camera_angle", label: "Camera angle", type: "suggest",
    options: ["Eye level", "Low angle", "High angle", "Bird's-eye", "Over the shoulder", "Point of view", "Dutch tilt"] },
  { key: "camera_movement", label: "Camera movement", type: "suggest",
    options: ["Static", "Slow push in", "Pull out", "Pan left", "Pan right", "Tilt up", "Tilt down", "Tracking", "Orbit", "Handheld", "Zoom"] },
  { key: "camera_instructions", label: "Other camera notes", long: true },
  { key: "lighting_preset", label: "Lighting preset", type: "suggest",
    options: ["Soft daylight", "Golden hour", "Overcast", "Night, moonlight", "Candle / firelight", "Neon", "High contrast", "Silhouette"] },
  { key: "lighting", label: "Lighting notes" },
  { key: "colour_palette", label: "Colour palette" },
  { key: "transition_in", label: "Transition in", type: "suggest", options: ["Cut", "Fade from black", "Cross dissolve", "Match cut", "Whip pan", "Zoom transition"] },
  { key: "transition_out", label: "Transition out", type: "suggest", options: ["Cut", "Fade to black", "Cross dissolve", "Match cut", "Whip pan", "Zoom transition"] },
  { key: "duration_seconds", label: "Duration (seconds)", type: "number", section: "Timing and planned outputs" },
  { key: "aspect_ratio", label: "Aspect ratio", type: "select", options: ["9:16", "16:9"] },
  { key: "production_approach", label: "How this scene will be made", type: "select",
    options: ["", "stills_and_motion", "video_clip", "no_visuals"], labels: PRODUCTION_APPROACHES },
  { key: "planned_images", label: "Images to generate", type: "number", step: "1" },
  { key: "planned_video_seconds", label: "Video seconds to generate", type: "number" },
  { key: "voice_over", label: "Has a voice-over (narration or dialogue is voiced)", type: "checkbox" },
  { key: "generation_prompt", label: "Generation prompt", long: true, section: "Prompt" },
  { key: "negative_prompt", label: "Avoid (negative prompt)", long: true },
];

/** Fields compared in the version history (characters are stored as ids). */
export const SCENE_HISTORY_FIELDS: Field[] = [...SCENE_FIELDS, { key: "character_ids", label: "Characters" }];
