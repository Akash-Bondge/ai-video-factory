import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { VersionForm } from "@/components/version-form";
import { VersionHistory } from "@/components/version-history";
import { backendUrl, getAccessToken } from "@/lib/backend";
import { CHARACTER_FIELDS } from "@/lib/characters";
import { createClient } from "@/lib/supabase/server";
import type { VersionRow } from "@/lib/versions";
import { attachImage, detachImage, restoreCharacter, saveCharacter, setCharacterArchived } from "../actions";
import { CharacterImageUploader } from "./image-uploader";

export default async function CharacterPage({ params, searchParams }: PageProps<"/characters/[id]">) {
  const { id } = await params;
  const { v } = await searchParams;
  if (!z.uuid().safeParse(id).success) notFound();
  const supabase = await createClient();
  const [{ data: shell }, { data: versions }, token] = await Promise.all([
    supabase.from("characters").select("id, current_version_id, archived_at").eq("id", id).maybeSingle(),
    supabase.from("character_versions").select("*").eq("character_id", id).order("version_number", { ascending: false }),
    getAccessToken(),
  ]);
  if (!shell) notFound();
  const all = (versions ?? []) as VersionRow[];
  const current = all.find((x) => x.id === shell.current_version_id) ?? all[0];
  const images = (current?.reference_asset_ids as string[] | undefined) ?? [];
  const archived = Boolean(shell.archived_at);

  return (
    <div className="max-w-6xl">
      <Link href="/characters" className="text-sm text-zinc-500 hover:text-zinc-900">← Characters</Link>
      <div className="mb-6 mt-2 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">{String(current?.name ?? "Character")}</h1>
          <p className="text-sm text-zinc-500">Version {current?.version_number}{archived ? " · archived" : ""}</p>
        </div>
        <form action={setCharacterArchived.bind(null, id, !archived)}>
          <button className="rounded-lg border border-zinc-300 bg-white px-4 py-2 text-sm hover:bg-zinc-50">
            {archived ? "Restore character" : "Archive character"}
          </button>
        </form>
      </div>

      <section className="mb-8">
        <h2 className="text-sm font-semibold">Reference images</h2>
        <div className="mt-3 flex flex-wrap gap-3">
          {images.map((assetId) => (
            <div key={assetId} className="w-36 overflow-hidden rounded-xl border border-zinc-200 bg-white">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/media/${assetId}/thumbnail`} alt="" className="aspect-square w-full object-cover" />
              <form action={detachImage.bind(null, id, assetId)} className="p-2 text-center">
                <button className="text-xs text-zinc-500 underline">Remove from character</button>
              </form>
            </div>
          ))}
          {images.length === 0 && <p className="text-sm text-zinc-500">None yet.</p>}
        </div>
        {token && (
          <div className="mt-3">
            <CharacterImageUploader backendUrl={backendUrl()} token={token} attach={attachImage.bind(null, id)} />
          </div>
        )}
        <p className="mt-2 text-xs text-zinc-500">Adding or removing an image saves a new version. Removed images stay stored.</p>
      </section>

      <div className="grid gap-8 lg:grid-cols-[1fr_22rem]">
        <VersionForm
          key={current?.id}
          action={saveCharacter.bind(null, id)}
          fields={CHARACTER_FIELDS}
          values={current ?? {}}
          submitLabel="Save as new version"
        />
        <VersionHistory
          versions={all}
          currentId={shell.current_version_id}
          fields={CHARACTER_FIELDS}
          baseHref={`/characters/${id}`}
          viewing={v ? Number(v) : undefined}
          restore={restoreCharacter.bind(null, id)}
        />
      </div>
    </div>
  );
}
