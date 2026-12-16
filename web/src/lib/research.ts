export const IDEA_STATUSES = { new: "New", shortlisted: "Shortlisted", rejected: "Rejected", promoted: "Promoted to project" } as const;
export type IdeaStatus = keyof typeof IDEA_STATUSES;

export const SOURCE_TYPES = {
  article: "Article", video: "Video", book: "Book", interview: "Interview", website: "Website", dataset: "Dataset", other: "Other",
} as const;
export const NOTE_TYPES = { topic: "Topic research", audience: "Audience research", competitor_reference: "Competitor / reference analysis", other: "Other" } as const;

export type Idea = {
  id: string; title: string; logline: string; category: string; audience: string; tags: string[]; notes: string;
  status: IdeaStatus; project_id: string | null; archived_at: string | null; updated_at: string;
};
export type Source = {
  id: string; title: string; source_type: keyof typeof SOURCE_TYPES; url: string | null; author: string;
  published_on: string | null; accessed_on: string; summary: string; key_facts: string; usage_notes: string;
  reliability: number | null; tags: string[]; project_id: string | null; idea_id: string | null; archived_at: string | null; created_at: string;
};
export type Note = {
  id: string; title: string; note_type: keyof typeof NOTE_TYPES; body: string; source_ids: string[]; tags: string[];
  project_id: string | null; idea_id: string | null; archived_at: string | null; created_at: string;
};

export const parseTags = (raw: string) =>
  [...new Set(raw.split(",").map((t) => t.trim().slice(0, 40)).filter(Boolean))].slice(0, 30);
