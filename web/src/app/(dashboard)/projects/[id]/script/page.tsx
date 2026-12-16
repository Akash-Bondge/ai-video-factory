import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ApprovalForm } from "@/components/approval-form";
import { ProjectTabs } from "@/components/project-tabs";
import { DECISION_STYLE, DECISIONS, type Decision } from "@/lib/control";
import { type Block, diffLines, toLines } from "@/lib/script";
import { createClient } from "@/lib/supabase/server";
import { createBreakdown, restoreScript, saveScript, setWordsPerMinute } from "./actions";
import { BreakdownButton } from "./breakdown-button";
import { ScriptEditor } from "./script-editor";

type Version = { id: string; version_number: number; title: string; blocks: Block[]; change_note: string; created_at: string };

export default async function ScriptPage({ params, searchParams }: PageProps<"/projects/[id]/script">) {
  const { id } = await params;
  const sp = await searchParams;
  if (!z.uuid().safeParse(id).success) notFound();
  const supabase = await createClient();
  const [{ data: project }, { data: script }, { data: chars }] = await Promise.all([
    supabase.from("projects").select("id, name, target_duration_seconds").eq("id", id).maybeSingle(),
    supabase.from("scripts").select("id, current_version_id, words_per_minute, approval_status").eq("project_id", id)
      .is("archived_at", null).order("created_at").limit(1).maybeSingle(),
    supabase.from("characters").select("id, current:character_versions!characters_current_fk(name)").is("archived_at", null),
  ]);
  if (!project) notFound();
  const [{ data: vs }, { data: boards }, { data: decisions }] = script
    ? await Promise.all([
        supabase.from("script_versions").select("*").eq("script_id", script.id).order("version_number", { ascending: false }),
        supabase.from("storyboards").select("id, title, created_at, source_script_version_id").eq("project_id", id)
          .not("source_script_version_id", "is", null).order("created_at", { ascending: false }),
        supabase.from("approvals").select("id, decision, comments, created_at, subject_version_id").eq("subject_id", script.id)
          .order("created_at", { ascending: false }),
      ])
    : [{ data: [] }, { data: [] }, { data: [] }];
  const versions = (vs ?? []) as Version[];
  const current = versions.find((v) => v.id === script?.current_version_id) ?? versions[0];
  const byId = new Map(versions.map((v) => [v.id, v.version_number]));
  const characters = ((chars ?? []) as unknown as { id: string; current: { name: string } | null }[])
    .map((c) => ({ id: c.id, name: c.current?.name ?? "Unnamed" }));
  const names = Object.fromEntries(characters.map((c) => [c.id, c.name]));
  const status = (script?.approval_status ?? "pending_review") as Decision;
  const wpm = script?.words_per_minute ?? 150;

  const a = Number(sp.a), b = Number(sp.b);
  const va = versions.find((v) => v.version_number === a);
  const vb = versions.find((v) => v.version_number === b);
  const diff = va && vb ? diffLines(toLines(va.blocks, names), toLines(vb.blocks, names)) : null;
  const base = `/projects/${id}/script`;

  return (
    <div className="max-w-7xl">
      <Link href="/projects" className="text-sm text-zinc-500 hover:text-zinc-900">← Projects</Link>
      <h1 className="mb-4 mt-2 text-2xl font-semibold">{project.name}</h1>
      <ProjectTabs projectId={id} active="script" />

      <div className="grid gap-8 xl:grid-cols-[1fr_22rem]">
        <div>
          <p className="mb-3 text-sm text-zinc-500">
            {current ? `Version ${current.version_number}` : "No script yet: start writing below."} Every save is kept; nothing is overwritten.
          </p>
          <ScriptEditor key={current?.id ?? "new"} action={saveScript.bind(null, id)}
            initial={current ? { title: current.title, blocks: current.blocks } : null}
            characters={characters} wordsPerMinute={wpm} targetSeconds={project.target_duration_seconds ?? null} />

          {diff && (
            <section className="mt-8 rounded-2xl border border-zinc-900 bg-white p-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold">Version {a} → version {b}</h2>
                <Link href={base} className="text-xs underline">Close</Link>
              </div>
              <pre className="mt-3 max-h-[32rem] overflow-auto whitespace-pre-wrap font-mono text-xs leading-relaxed">
                {diff.map((d, i) => (
                  <div key={i} className={d.kind === "added" ? "bg-green-50 text-green-800" : d.kind === "removed" ? "bg-red-50 text-red-700 line-through" : "text-zinc-600"}>
                    {d.kind === "added" ? "+ " : d.kind === "removed" ? "− " : "  "}{d.text || " "}
                  </div>
                ))}
              </pre>
            </section>
          )}
        </div>

        <aside className="space-y-6">
          <section className="space-y-3 rounded-2xl border border-zinc-200 bg-white p-4">
            <div className="flex items-center gap-2">
              <p className="text-sm font-semibold">Stage 2 — Script</p>
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${DECISION_STYLE[status]}`}>{DECISIONS[status]}</span>
            </div>
            {script && current ? (
              <ApprovalForm projectId={id} stage="script" subjectType="script" subjectId={script.id} returnTo={base} />
            ) : <p className="text-sm text-zinc-500">Save the script first.</p>}
            <p className="text-xs text-zinc-500">A decision applies to the version you reviewed. Saving a new version sets it back to pending.</p>
            <ol className="space-y-1 text-xs">
              {(decisions ?? []).map((d) => (
                <li key={d.id as string}>
                  <span className={`rounded px-1.5 ${DECISION_STYLE[d.decision as Decision]}`}>{DECISIONS[d.decision as Decision]}</span>{" "}
                  v{byId.get(d.subject_version_id as string) ?? "?"} · {new Date(d.created_at as string).toLocaleString()}{d.comments ? ` — “${d.comments}”` : ""}
                </li>
              ))}
            </ol>
          </section>

          {script && <BreakdownButton action={createBreakdown.bind(null, id, script.id)} approved={status === "approved"} />}
          {(boards ?? []).length > 0 && (
            <ul className="space-y-1 text-sm">
              {(boards ?? []).map((sb) => (
                <li key={sb.id as string}><Link href={`/storyboards/${sb.id}`} className="underline">{sb.title as string}</Link></li>
              ))}
            </ul>
          )}

          <form action={setWordsPerMinute.bind(null, id)} className="flex items-end gap-2 rounded-2xl border border-zinc-200 bg-white p-4 text-sm">
            <label className="flex-1">Speaking rate (words per minute)
              <input name="words_per_minute" type="number" min={60} max={300} defaultValue={wpm} className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2" />
            </label>
            <button className="rounded-lg border border-zinc-300 px-3 py-2">Set</button>
          </form>

          <section>
            <h2 className="text-sm font-semibold">Versions</h2>
            {versions.length >= 2 && (
              <form className="mt-2 flex items-center gap-2 text-sm" action={base}>
                Compare
                <select name="a" defaultValue={versions[1]?.version_number} className="rounded border border-zinc-300 px-1 py-1">
                  {versions.map((v) => <option key={v.id} value={v.version_number}>v{v.version_number}</option>)}
                </select>
                →
                <select name="b" defaultValue={versions[0]?.version_number} className="rounded border border-zinc-300 px-1 py-1">
                  {versions.map((v) => <option key={v.id} value={v.version_number}>v{v.version_number}</option>)}
                </select>
                <button className="rounded border border-zinc-300 px-2 py-1">Show</button>
              </form>
            )}
            <ol className="mt-3 space-y-2 text-sm">
              {versions.map((v) => (
                <li key={v.id} className="rounded-lg border border-zinc-200 bg-white p-3">
                  <div className="flex items-center justify-between">
                    <span className="font-medium">
                      Version {v.version_number}
                      {v.id === script?.current_version_id && <span className="ml-2 rounded bg-zinc-900 px-1.5 py-0.5 text-[10px] uppercase text-white">current</span>}
                    </span>
                    {v.id !== script?.current_version_id && (
                      <form action={restoreScript.bind(null, id, v.version_number)}><button className="text-xs underline">Restore</button></form>
                    )}
                  </div>
                  <p className="text-xs text-zinc-500">{new Date(v.created_at).toLocaleString()} · {v.blocks.length} blocks</p>
                  {v.change_note && <p className="text-xs italic text-zinc-600">“{v.change_note}”</p>}
                </li>
              ))}
            </ol>
          </section>
        </aside>
      </div>
    </div>
  );
}
