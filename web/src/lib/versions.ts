export type Field = {
  key: string;
  label: string;
  long?: boolean;
  /** suggest = free text with suggestions; select = fixed list (labels optional). */
  type?: "number" | "select" | "suggest" | "checkbox";
  options?: string[];
  labels?: Record<string, string>;
  step?: string;
  /** Heading shown above this field. */
  section?: string;
};

export type VersionRow = Record<string, unknown> & {
  id: string;
  version_number: number;
  change_note: string;
  created_at: string;
};

const show = (v: unknown) => (Array.isArray(v) ? v.join(", ") : v === null || v === undefined ? "" : String(v));

/** Labels of the fields that differ between a version and the one before it. */
export function changedFields(fields: Field[], current: VersionRow, previous?: VersionRow): string[] {
  if (!previous) return ["Created"];
  return fields.filter((f) => show(current[f.key]) !== show(previous[f.key])).map((f) => f.label);
}

export function display(v: unknown): string {
  return show(v) || "—";
}

/** Copy only the editable content fields from a version (used for restore and duplicate). */
export function contentOf(fields: Field[], row: Record<string, unknown>, extra: string[] = []): Record<string, unknown> {
  return Object.fromEntries([...fields.map((f) => f.key), ...extra].map((k) => [k, row[k]]));
}
