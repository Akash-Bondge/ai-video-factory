export type Asset = {
  id: string;
  kind: string;
  status: "active" | "rejected" | "archived" | "selected" | "deleted";
  deleted_at: string | null;
  title: string;
  tags: string[];
  notes: string;
  source_url: string | null;
  original_filename: string;
  mime_type: string;
  size_bytes: number;
  duration_seconds: string | null;
  width: number | null;
  height: number | null;
  thumbnail_key: string | null;
  project_id: string | null;
  created_at: string;
};

export type Licence = {
  id: string;
  source: string;
  provider: string;
  licence_type: string;
  commercial_use: boolean | null;
  attribution: string;
  notes: string;
  created_at: string;
};

export function formatBytes(n: number): string {
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(0)} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  return `${(n / 1024 ** 3).toFixed(2)} GB`;
}
