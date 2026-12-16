import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ProjectTabs } from "@/components/project-tabs";
import { CAPABILITIES } from "@/lib/prices";
import { createClient } from "@/lib/supabase/server";

type Check = { sort: number; item: string; ok: boolean; detail: string };
type Estimate = {
  scenes: { scene_id: string; position: number; title: string; images: number; video_seconds: number; voice_chars: number }[];
  totals: { images: number; video_seconds: number; voice_chars: number; transcription_minutes: number };
  prices: Record<string, { label: string; unit_cost_usd: number | null; checked_on: string | null }>;
  known_cost_usd: number; unknown: string[]; complete: boolean; fits_budget: boolean; problems: string[];
  budget: { monthly_limit_usd: number | null; remaining_usd: number | null; per_video_limit_usd: number | null; project_allocation_usd: number | null };
};

export default async function ProductionPage({ params, searchParams }: PageProps<"/projects/[id]/production">) {
  const { id } = await params;
  const { board } = await searchParams;
  if (!z.uuid().safeParse(id).success) notFound();
  const supabase = await createClient();
  const [{ data: project }, { data: boards }, { data: approvals }] = await Promise.all([
    supabase.from("projects").select("id, name").eq("id", id).maybeSingle(),
    supabase.from("storyboards").select("id, title, created_at").eq("project_id", id).is("archived_at", null).order("created_at", { ascending: false }),
    supabase.from("approvals").select("subject_id, decision, created_at").eq("project_id", id).eq("subject_type", "storyboard")
      .order("created_at", { ascending: false }),
  ]);
  if (!project) notFound();
  const list = boards ?? [];
  // Default: the most recently approved storyboard, else the newest.
  const approved = (approvals ?? []).find((a) => a.decision === "approved")?.subject_id as string | undefined;
  const chosen = list.find((b) => b.id === board) ?? list.find((b) => b.id === approved) ?? list[0];

  const [{ data: checks }, { data: est }] = chosen
    ? await Promise.all([
        supabase.rpc("production_readiness", { p_storyboard: chosen.id }),
        supabase.rpc("estimate_storyboard_cost", { p_storyboard: chosen.id }),
      ])
    : [{ data: null }, { data: null }];
  const items = ((checks ?? []) as Check[]).sort((a, b) => a.sort - b.sort);
  const ready = items.length > 0 && items.every((c) => c.ok);
  const e = est as Estimate | null;
  const money = (n: number | null | undefined) => (n === null || n === undefined ? "—" : `$${Number(n).toFixed(2)}`);
  const price = (cap: string) => e?.prices?.[cap]?.unit_cost_usd;

  return (
    <div className="max-w-6xl">
      <Link href="/projects" className="text-sm text-zinc-500 hover:text-zinc-900">← Projects</Link>
      <h1 className="mb-4 mt-2 text-2xl font-semibold">{project.name}</h1>
      <ProjectTabs projectId={id} active="production" />

      {list.length === 0 ? (
        <p className="text-sm text-zinc-500">No storyboard yet. Approve the script and create a scene breakdown on the Script tab.</p>
      ) : (
        <>
          <form className="mb-6 flex flex-wrap items-center gap-2 text-sm">
            Storyboard
            <select name="board" defaultValue={chosen?.id} className="rounded-lg border border-zinc-300 bg-white px-3 py-2">
              {list.map((b) => <option key={b.id} value={b.id}>{b.title}{b.id === approved ? " (approved)" : ""}</option>)}
            </select>
            <button className="rounded-lg border border-zinc-300 px-3 py-2">Check</button>
            {chosen && <Link href={`/storyboards/${chosen.id}`} className="underline">Open storyboard</Link>}
          </form>

          <div className="grid gap-8 lg:grid-cols-[1fr_24rem]">
            <section>
              <div className={`mb-4 rounded-2xl p-4 ${ready ? "bg-green-50 text-green-800" : "bg-amber-50 text-amber-900"}`}>
                <p className="font-semibold">{ready ? "Ready for production" : `Not ready: ${items.filter((c) => !c.ok).length} of ${items.length} checks open`}</p>
                <p className="text-sm">
                  {ready ? "Everything Phase 4 needs is in place. Nothing starts automatically and nothing is spent."
                    : "Fix the items below. This page only reports; it never starts generation or spends money."}
                </p>
              </div>
              <ol className="space-y-2">
                {items.map((c) => (
                  <li key={c.sort} className="flex gap-3 rounded-xl border border-zinc-200 bg-white p-3 text-sm">
                    <span aria-hidden className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs text-white ${c.ok ? "bg-green-600" : "bg-amber-500"}`}>{c.ok ? "✓" : "!"}</span>
                    <div>
                      <p className="font-medium">{c.item}<span className="sr-only">{c.ok ? " (done)" : " (open)"}</span></p>
                      <p className="text-zinc-600">{c.detail}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </section>

            {e && (
              <aside className="space-y-4">
                <section className="rounded-2xl border border-zinc-200 bg-white p-4 text-sm">
                  <h2 className="font-semibold">Estimated production cost</h2>
                  <p className="mt-1 text-2xl font-semibold">{e.complete ? money(e.known_cost_usd) : "Unknown"}</p>
                  {!e.complete && <p className="text-xs text-amber-700">Known part {money(e.known_cost_usd)}; no price yet for {e.unknown.map((u) => CAPABILITIES[u as keyof typeof CAPABILITIES]?.label ?? u).join(", ")}.</p>}
                  <table className="mt-3 w-full text-xs">
                    <thead className="text-left text-zinc-500"><tr><th className="py-1">What</th><th>Amount</th><th>Price</th></tr></thead>
                    <tbody>
                      <tr><td className="py-1">Images</td><td>{e.totals.images}</td><td>{price("image") ?? "unknown"}</td></tr>
                      <tr><td className="py-1">Video seconds</td><td>{Number(e.totals.video_seconds)}</td><td>{price("video_second") ?? "unknown"}</td></tr>
                      <tr><td className="py-1">Voice characters</td><td>{e.totals.voice_chars}</td><td>{price("voice_1k_chars") !== undefined && price("voice_1k_chars") !== null ? `${price("voice_1k_chars")} / 1k` : "unknown"}</td></tr>
                      <tr><td className="py-1">Transcription minutes</td><td>{Number(e.totals.transcription_minutes)}</td><td>{price("transcription_minute") ?? "unknown"}</td></tr>
                    </tbody>
                  </table>
                  <Link href="/settings/prices" className="mt-2 inline-block text-xs underline">Edit prices</Link>
                </section>
                <section className="rounded-2xl border border-zinc-200 bg-white p-4 text-sm">
                  <h2 className="font-semibold">Budget</h2>
                  <dl className="mt-2 grid grid-cols-2 gap-1 text-xs">
                    <dt className="text-zinc-500">Monthly limit</dt><dd>{money(e.budget.monthly_limit_usd)}</dd>
                    <dt className="text-zinc-500">Left this month</dt><dd>{money(e.budget.remaining_usd)}</dd>
                    <dt className="text-zinc-500">Per-video limit</dt><dd>{money(e.budget.per_video_limit_usd)}</dd>
                    <dt className="text-zinc-500">Project budget</dt><dd>{money(e.budget.project_allocation_usd)}</dd>
                  </dl>
                  {e.problems.length > 0 && <ul className="mt-2 list-disc pl-4 text-xs text-amber-800">{e.problems.map((p) => <li key={p}>{p}</li>)}</ul>}
                  <Link href="/usage" className="mt-2 inline-block text-xs underline">Set budget limits</Link>
                </section>
                <section className="rounded-2xl border border-zinc-200 bg-white p-4 text-xs">
                  <h2 className="text-sm font-semibold">Per scene</h2>
                  <table className="mt-2 w-full">
                    <thead className="text-left text-zinc-500"><tr><th className="py-1">#</th><th>Scene</th><th>Img</th><th>Video s</th><th>Voice</th></tr></thead>
                    <tbody>
                      {e.scenes.map((s) => (
                        <tr key={s.scene_id} className="border-t border-zinc-100">
                          <td className="py-1">{s.position}</td>
                          <td className="max-w-32 truncate"><Link href={`/storyboards/${chosen!.id}/scenes/${s.scene_id}`} className="underline">{s.title}</Link></td>
                          <td>{s.images}</td><td>{Number(s.video_seconds)}</td><td>{s.voice_chars}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </section>
              </aside>
            )}
          </div>
        </>
      )}
    </div>
  );
}
