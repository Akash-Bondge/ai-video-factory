import type { Field } from "@/lib/versions";

export const CONCEPT_FIELDS: Field[] = [
  { key: "title", label: "Concept title" },
  { key: "premise", label: "Premise", long: true },
  { key: "hook", label: "Hook (first seconds)", long: true },
  { key: "theme", label: "Theme" },
  { key: "tone", label: "Tone" },
  { key: "target_audience", label: "Target audience" },
  { key: "why_original", label: "Why this is original", long: true },
];
export const CONCEPT_HISTORY_FIELDS: Field[] = [
  ...CONCEPT_FIELDS,
  { key: "character_ids", label: "Characters" },
  { key: "research_source_ids", label: "Research used for facts" },
];

export const STRUCTURES = {
  shorts_hook_build_payoff: { label: "Shorts: hook → build → payoff", beats: ["Hook (0–3 s)", "Build", "Twist / escalation", "Payoff", "Loop or call to action"] },
  three_act: { label: "Three acts", beats: ["Act 1: setup", "Inciting incident", "Act 2: rising conflict", "Midpoint", "Crisis", "Act 3: climax", "Resolution"] },
  custom: { label: "Custom", beats: [] as string[] },
} as const;
export type Structure = keyof typeof STRUCTURES;
export type Beat = { label: string; text: string };

export const OUTLINE_HISTORY_FIELDS: Field[] = [
  { key: "title", label: "Title" },
  { key: "structure", label: "Structure" },
  { key: "beats_text", label: "Beats", long: true },
];
export const beatsText = (beats: Beat[]) => beats.map((b, i) => `${i + 1}. ${b.label}: ${b.text}`).join("\n");
