import Link from "next/link";
import { KINDS, type Kind } from "@/lib/prompts";
import { createClient } from "@/lib/supabase/server";

type Row = { id: string; archived_at: string | null; updated_at: string; current: { name: string; version_number: number } | null };

function Section({ kind, rows }: { kind: Kind; rows: Row[] }) {
  return (
    <section>
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold">{KINDS[kind].label}s</h2>
        <Link href={`/prompts/new?kind=${kind}`} className="rounded-lg bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white">New {KINDS[kind].label.toLowerCase()}</Link>
      </div>
      <ul className="mt-3 divide-y divide-zinc-100 rounded-2xl border border-zinc-200 bg-white">
        {rows.map((r) => (
          <li key={r.id}>
            <Link href={`/prompts/${kind}/${r.id}`} className="flex justify-between px-5 py-3 text-sm hover:bg-zinc-50">
              <span className={r.archived_at ? "text-zinc-400" : "font-medium"}>{r.current?.name}{r.archived_at ? " (archived)" : ""}</span>
              <span className="text-xs text-zinc-500">v{r.current?.version_number} · {new Date(r.updated_at).toLocaleDateString()}</span>
            </Link>
          </li>
        ))}
        {rows.length === 0 && <li className="px-5 py-4 text-sm text-zinc-500">None yet.</li>}
      </ul>
    </section>
  )
}

export default async function PromptsPage() {
  const supabase = await createClient();
  const load = (k: Kind) =>
    supabase.from(KINDS[k].shell)
      .select(`id, archived_at, updated_at, current:${KINDS[k].versions}!${KINDS[k].currentFk}(name, version_number)`)
      .order("updated_at", { ascending: false });
  const [{ data: prompts }, { data: templates }] = await Promise.all([load("prompt"), load("template")]);

  return (
    <div className="max-w-4xl space-y-8">
      <div>
        <h1 className="text-2xl font-semibold">Prompts & Templates</h1>
        <p className="mt-1 text-sm text-zinc-500">Stored separately from outputs. Every save is a new version; old versions are kept and can be restored.</p>
      </div>
      <Section kind="prompt" rows={(prompts ?? []) as unknown as Row[]} />
      <Section kind="template" rows={(templates ?? []) as unknown as Row[]} />
    </div>
  );
}
