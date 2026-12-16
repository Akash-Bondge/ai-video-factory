import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { VersionForm } from "@/components/version-form";
import { VersionHistory } from "@/components/version-history";
import { STYLE_FIELDS } from "@/lib/styles";
import { createClient } from "@/lib/supabase/server";
import type { VersionRow } from "@/lib/versions";
import { restoreStyle, saveStyle, setStyleArchived, setStyleReferences } from "../actions";

export default async function StylePage({ params, searchParams }: PageProps<"/styles/[id]">) {
  const { id } = await params;
  const { v } = await searchParams;
  if (!z.uuid().safeParse(id).success) notFound();
  const supabase = await createClient();
  const [{ data: shell }, { data: versions }, { data: refs }, { data: analyses }] = await Promise.all([
    supabase.from("style_profiles").select("id, current_version_id, archived_at").eq("id", id).maybeSingle(),
    supabase.from("style_profile_versions").select("*").eq("style_profile_id", id).order("version_number", { ascending: false }),
    supabase.from("assets").select("id, title, kind, thumbnail_key").in("kind", ["reference_video", "reference_image"])
      .neq("status", "deleted").order("created_at", { ascending: false }),
    supabase.from("reference_analyses").select("asset_id").eq("style_profile_id", id),
  ]);
  if (!shell) notFound();
  const all = (versions ?? []) as VersionRow[];
  const current = all.find((x) => x.id === shell.current_version_id) ?? all[0];
  const chosen = new Set((current?.reference_asset_ids as string[] | undefined) ?? []);
  const archived = Boolean(shell.archived_at);

  return (
    <div className="max-w-6xl">
      <Link href="/styles" className="text-sm text-zinc-500 hover:text-zinc-900">← Style profiles</Link>
      <div className="mb-6 mt-2 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">{String(current?.name ?? "Style profile")}</h1>
          <p className="text-sm text-zinc-500">Version {current?.version_number}{archived ? " · archived" : ""}
            {(analyses ?? []).length > 0 && <> · built from <Link className="underline" href={`/references/${analyses![0].asset_id}`}>a reference analysis</Link></>}
          </p>
        </div>
        <form action={setStyleArchived.bind(null, id, !archived)}>
          <button className="rounded-lg border border-zinc-300 bg-white px-4 py-2 text-sm hover:bg-zinc-50">{archived ? "Restore" : "Archive"}</button>
        </form>
      </div>

      <section className="mb-8">
        <h2 className="text-sm font-semibold">Reference files</h2>
        <p className="text-xs text-zinc-500">References show the direction only. Footage, scripts and characters are never copied (spec §6).</p>
        <form action={setStyleReferences.bind(null, id)} className="mt-3">
          <div className="flex flex-wrap gap-3">
            {(refs ?? []).map((a) => (
              <label key={a.id} className={`w-36 cursor-pointer overflow-hidden rounded-xl border bg-white text-xs ${chosen.has(a.id) ? "border-zinc-900 ring-2 ring-zinc-900" : "border-zinc-200"}`}>
                {a.thumbnail_key
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={`/media/${a.id}/thumbnail`} alt="" className="aspect-video w-full object-cover" />
                  : <div className="aspect-video w-full bg-zinc-100" />}
                <span className="flex items-center gap-1 p-2">
                  <input type="checkbox" name="reference_asset_ids" value={a.id} defaultChecked={chosen.has(a.id)} />
                  <span className="truncate">{a.title || "Untitled"}</span>
                </span>
              </label>
            ))}
            {(refs ?? []).length === 0 && <p className="text-sm text-zinc-500">Upload reference videos or images in the <Link href="/references" className="underline">Reference Library</Link>.</p>}
          </div>
          {(refs ?? []).length > 0 && <button className="mt-3 rounded-lg border border-zinc-300 px-3 py-1.5 text-sm">Save reference choice (new version)</button>}
        </form>
      </section>

      <div className="grid gap-8 lg:grid-cols-[1fr_22rem]">
        <VersionForm key={current?.id} action={saveStyle.bind(null, id)} fields={STYLE_FIELDS} values={current ?? {}} submitLabel="Save as new version" />
        <VersionHistory versions={all} currentId={shell.current_version_id} fields={STYLE_FIELDS} baseHref={`/styles/${id}`}
          viewing={v ? Number(v) : undefined} restore={restoreStyle.bind(null, id)} />
      </div>
    </div>
  );
}
