import { z } from "zod";

export const VIDEO_FORMATS = {
  short_vertical_9_16: "Short · vertical 9:16",
  long_horizontal_16_9: "Long-form · horizontal 16:9",
} as const;

export const PROJECT_STATUSES = {
  idea: "Idea",
  research: "Research",
  scripting: "Scripting",
  storyboarding: "Storyboarding",
  production: "Production",
  editing: "Editing",
  review: "Review",
  ready_to_publish: "Ready to publish",
  published: "Published",
  archived: "Archived",
} as const;

export type VideoFormat = keyof typeof VIDEO_FORMATS;
export type ProjectStatus = keyof typeof PROJECT_STATUSES;

export type Project = {
  id: string;
  workspace_id: string;
  name: string;
  description: string;
  content_category: string;
  target_audience: string;
  language: string;
  video_format: VideoFormat;
  target_duration_seconds: number | null;
  status: ProjectStatus;
  budget_allocation_usd: string | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
};

const optionalNumber = (schema: z.ZodNumber) =>
  z.preprocess((v) => (v === "" || v === null || v === undefined ? null : Number(v)), schema.nullable());

/** Mirrors the database CHECK constraints so errors show up in the form first. */
export const ProjectInput = z.object({
  name: z.string().trim().min(1, "Name is required").max(200),
  description: z.string().trim().max(5000).default(""),
  content_category: z.string().trim().max(120).default(""),
  target_audience: z.string().trim().max(500).default(""),
  language: z.string().trim().min(2).max(35).default("en"),
  video_format: z.enum(Object.keys(VIDEO_FORMATS) as [VideoFormat, ...VideoFormat[]]),
  target_duration_seconds: optionalNumber(z.number().int().min(1).max(14400)),
  status: z
    .enum(Object.keys(PROJECT_STATUSES) as [ProjectStatus, ...ProjectStatus[]])
    .default("idea"),
  budget_allocation_usd: optionalNumber(z.number().min(0).max(99_999_999)),
});

export type ProjectInputValues = z.infer<typeof ProjectInput>;

export function formatDuration(seconds: number | null): string {
  if (!seconds) return "—";
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return m ? `${m}m ${s.toString().padStart(2, "0")}s` : `${s}s`;
}
