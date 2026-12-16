import Link from "next/link";
import { createClient } from "@/lib/supabase/server";

type Row = { id: string; archived_at: string | null; current: { name: string; summary: string; version_number: number; reference_asset_ids: string[] } | null };

export default async function StylesPage({ searchParams }: PageProps<"/styles">) {
  const { archived } = await searchParams;
  const showArchived = archived === "1";
  const supabase = await createClient();
  let q = supabase.from("style_profiles")
    .select("id, archived_at, current:style_profile_versions!style_profiles_current_fk(name, summary, version_number, reference_asset_ids)")
    .order("created_at", { ascending: false });
  q = showArchived ? q.not("archived_at", "is", null) : q.is("archived_at", null);
  const [{ data }, { data: projects }] = await Promise.all([q, supabase.from("projects").select("style_profile_id").not("style_profile_id", "is", null)]);
  const used = new Map<string, number>();
  for (const p of projects ?? []) used.set(p.style_profile_id as string, (used.get(p.style_profile_id as string) ?? 0) + 1);
  const rows = (data ?? []) as unknown as Row[];

  return (
    <div className="max-w-5xl">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Style profiles</h1>
          <p className="text-sm text-zinc-500">Reusable visual direction. Build one by hand or from a reference video analysis.</p>
        </div>
        <Link href="/styles/new" className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white">New style profile</Link>
      </div>
      <Link href={showArchived ? "/styles" : "/styles?archived=1"} className="text-sm underline">{showArchived ? "Show active" : "Show archived"}</Link>
      <ul className="mt-4 grid gap-3 sm:grid-cols-2">
        {rows.map((r) => (
          <li key={r.id}>
            <Link href={`/styles/${r.id}`} className="block rounded-2xl border border-zinc-200 bg-white p-4 hover:border-zinc-400">
              <p className="font-medium">{r.current?.name ?? "Untitled"}</p>
              <p className="mt-1 line-clamp-2 text-sm text-zinc-600">{r.current?.summary || "No summary yet."}</p>
              <p className="mt-2 text-xs text-zinc-500">
                Version {r.current?.version_number} · {r.current?.reference_asset_ids.length ?? 0} reference files · used by {used.get(r.id) ?? 0} projects
              </p>
            </Link>
          </li>
        ))}
        {rows.length === 0 && <li className="text-sm text-zinc-500">{showArchived ? "Nothing archived." : "No style profiles yet."}</li>}
      </ul>
    </div>
  );
}
