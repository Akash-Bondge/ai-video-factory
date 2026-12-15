import Link from "next/link";
import { createClient } from "@/lib/supabase/server";

type Row = {
  id: string;
  archived_at: string | null;
  updated_at: string;
  current: { name: string; description: string; version_number: number; reference_asset_ids: string[] } | null;
};

export default async function CharactersPage({ searchParams }: PageProps<"/characters">) {
  const { show } = await searchParams;
  const archived = show === "archived";
  const supabase = await createClient();
  let q = supabase
    .from("characters")
    .select("id, archived_at, updated_at, current:character_versions!characters_current_fk(name, description, version_number, reference_asset_ids)")
    .order("updated_at", { ascending: false });
  q = archived ? q.not("archived_at", "is", null) : q.is("archived_at", null);
  const { data } = await q;
  const rows = (data ?? []) as unknown as Row[];

  return (
    <div className="max-w-5xl">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Characters</h1>
        <Link href="/characters/new" className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white">New character</Link>
      </div>
      <div className="mt-4 flex gap-4 text-sm">
        <Link href="/characters" className={archived ? "text-zinc-500" : "font-medium"}>Active</Link>
        <Link href="/characters?show=archived" className={archived ? "font-medium" : "text-zinc-500"}>Archived</Link>
      </div>
      {rows.length === 0 && (
        <div className="mt-6 rounded-2xl border border-dashed border-zinc-300 bg-white p-8 text-center text-sm text-zinc-500">
          {archived ? "No archived characters." : "No characters yet."}
        </div>
      )}
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {rows.map((c) => (
          <Link key={c.id} href={`/characters/${c.id}`} className="overflow-hidden rounded-2xl border border-zinc-200 bg-white hover:shadow-sm">
            <div className="flex aspect-[4/3] items-center justify-center bg-zinc-100">
              {c.current?.reference_asset_ids?.[0] ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={`/media/${c.current.reference_asset_ids[0]}/thumbnail`} alt="" className="h-full w-full object-cover" />
              ) : (
                <span className="text-xs text-zinc-400">No reference image</span>
              )}
            </div>
            <div className="p-4">
              <p className="font-medium">{c.current?.name ?? "Untitled"}</p>
              <p className="mt-1 line-clamp-2 text-xs text-zinc-500">{c.current?.description}</p>
              <p className="mt-2 text-xs text-zinc-400">Version {c.current?.version_number}</p>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
