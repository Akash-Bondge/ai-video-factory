import Link from "next/link";
import { changedFields, display, type Field, type VersionRow } from "@/lib/versions";

type Props = {
  versions: VersionRow[]; // newest first
  currentId: string | null;
  fields: Field[];
  baseHref: string;
  viewing?: number;
  restore: (versionNumber: number) => Promise<void>;
  /** Query parameter used for viewing, so two histories can share a page. */
  viewParam?: string;
};

/** Every saved version, what changed, a read-only view, and restore (which saves a new version). */
export function VersionHistory({ versions, currentId, fields, baseHref, viewing, restore, viewParam = "v" }: Props) {
  const viewed = versions.find((v) => v.version_number === viewing);
  const before = viewed && versions.find((v) => v.version_number === viewed.version_number - 1);

  return (
    <section>
      <h2 className="text-sm font-semibold">Version history</h2>
      <p className="mt-1 text-xs text-zinc-500">Every save is kept. Restoring copies an old version into a new one.</p>
      <ol className="mt-3 space-y-2 text-sm">
        {versions.map((v, i) => {
          const isCurrent = v.id === currentId;
          return (
            <li key={v.id} className={`rounded-lg border bg-white p-3 ${viewing === v.version_number ? "border-zinc-900" : "border-zinc-200"}`}>
              <div className="flex items-center justify-between gap-2">
                <p className="font-medium">
                  Version {v.version_number}
                  {isCurrent && <span className="ml-2 rounded bg-zinc-900 px-1.5 py-0.5 text-[10px] uppercase text-white">current</span>}
                </p>
                <div className="flex gap-3 text-xs">
                  <Link href={`${baseHref}?${viewParam}=${v.version_number}`} className="underline">View</Link>
                  {!isCurrent && (
                    <form action={restore.bind(null, v.version_number)}>
                      <button className="underline">Restore</button>
                    </form>
                  )}
                </div>
              </div>
              <p className="text-xs text-zinc-500">{new Date(v.created_at).toLocaleString()}</p>
              {v.change_note && <p className="mt-1 text-xs italic text-zinc-600">“{v.change_note}”</p>}
              <p className="mt-1 text-xs text-zinc-600">{changedFields(fields, v, versions[i + 1]).join(", ") || "No content changes"}</p>
            </li>
          );
        })}
      </ol>

      {viewed && (
        <div className="mt-4 rounded-2xl border border-zinc-900 bg-white p-4">
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold">Version {viewed.version_number} {before ? `compared with ${before.version_number}` : ""}</p>
            <Link href={baseHref} className="text-xs underline">Close</Link>
          </div>
          <dl className="mt-3 space-y-2 text-xs">
            {fields.map((f) => {
              const now = display(viewed[f.key]);
              const was = before ? display(before[f.key]) : null;
              const changed = was !== null && was !== now;
              return (
                <div key={f.key}>
                  <dt className="font-medium text-zinc-700">{f.label}</dt>
                  {changed && <dd className="whitespace-pre-wrap text-red-700 line-through">{was}</dd>}
                  <dd className={`whitespace-pre-wrap ${changed ? "text-green-800" : "text-zinc-600"}`}>{now}</dd>
                </div>
              );
            })}
          </dl>
        </div>
      )}
    </section>
  );
}
