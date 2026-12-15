import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { VersionForm } from "@/components/version-form";
import { VersionHistory } from "@/components/version-history";
import { isKind, KINDS } from "@/lib/prompts";
import { createClient } from "@/lib/supabase/server";
import type { VersionRow } from "@/lib/versions";
import { restoreEntry, saveEntry, setEntryArchived } from "../../actions";

export default async function EntryPage({ params, searchParams }: PageProps<"/prompts/[kind]/[id]">) {
  const { kind, id } = await params;
  const { v } = await searchParams;
  if (!isKind(kind) || !z.uuid().safeParse(id).success) notFound();
  const k = KINDS[kind];
  const supabase = await createClient();
  const [{ data: shell }, { data: versions }] = await Promise.all([
    supabase.from(k.shell).select("id, current_version_id, archived_at").eq("id", id).maybeSingle(),
    supabase.from(k.versions).select("*").eq(k.fk, id).order("version_number", { ascending: false }),
  ]);
  if (!shell) notFound();
  const all = (versions ?? []) as VersionRow[];
  const current = all.find((x) => x.id === shell.current_version_id) ?? all[0];
  const archived = Boolean(shell.archived_at);

  return (
    <div className="max-w-6xl">
      <Link href="/prompts" className="text-sm text-zinc-500 hover:text-zinc-900">← Prompts & Templates</Link>
      <div className="mb-6 mt-2 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">{String(current?.name ?? k.label)}</h1>
          <p className="text-sm text-zinc-500">
            {k.label} · version {current?.version_number}{archived ? " · archived" : ""}
            {kind === "prompt" && Array.isArray(current?.variables) && (current.variables as string[]).length > 0
              ? ` · variables: ${(current.variables as string[]).join(", ")}` : ""}
          </p>
        </div>
        <form action={setEntryArchived.bind(null, kind, id, !archived)}>
          <button className="rounded-lg border border-zinc-300 bg-white px-4 py-2 text-sm">{archived ? "Restore" : "Archive"}</button>
        </form>
      </div>
      <div className="grid gap-8 lg:grid-cols-[1fr_22rem]">
        <VersionForm key={current?.id} action={saveEntry.bind(null, kind, id)} fields={k.fields} values={current ?? {}} submitLabel="Save as new version" />
        <VersionHistory versions={all} currentId={shell.current_version_id} fields={k.fields} baseHref={`/prompts/${kind}/${id}`}
          viewing={v ? Number(v) : undefined} restore={restoreEntry.bind(null, kind, id)} />
      </div>
    </div>
  );
}
