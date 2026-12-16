import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ApprovalForm } from "@/components/approval-form";
import { ProjectTabs } from "@/components/project-tabs";
import { DECISION_STYLE, DECISIONS, type Decision } from "@/lib/control";
import { createClient } from "@/lib/supabase/server";
import { addToCast, removeFromCast, setProjectStyle } from "./actions";

type Char = { id: string; archived_at: string | null; current_version_id: string;
  current: { name: string; description: string; reference_asset_ids: string[]; version_number: number } | null };
type Stage4 = { decision: Decision; decided_at: string; current: boolean; reviewed: { style_version_id: string | null; characters: Record<string, string> } };

export default async function CastPage({ params }: PageProps<"/projects/[id]/cast">) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const supabase = await createClient();
  const [{ data: project }, { data: styles }, { data: chars }, { data: cast }, { data: stage }] = await Promise.all([
    supabase.from("projects").select("id, name, style_profile_id").eq("id", id).maybeSingle(),
    supabase.from("style_profiles").select("id, archived_at, current_version_id, current:style_profile_versions!style_profiles_current_fk(name, version_number)"),
    supabase.from("characters").select("id, archived_at, current_version_id, current:character_versions!characters_current_fk(name, description, reference_asset_ids, version_number)"),
    supabase.from("project_cast").select("id, character_id, role").eq("project_id", id).is("removed_at", null).order("created_at"),
    supabase.rpc("stage4_status", { p_project: id }),
  ]);
  if (!project) notFound();
  const styleList = (styles ?? []) as unknown as { id: string; archived_at: string | null; current_version_id: string; current: { name: string; version_number: number } | null }[];
  const charList = (chars ?? []) as unknown as Char[];
  const byId = new Map(charList.map((c) => [c.id, c]));
  const inCast = new Set((cast ?? []).map((c) => c.character_id as string));
  const status = ((stage ?? []) as Stage4[])[0];
  const decision: Decision = status?.decision ?? "pending_review";
  const chosenStyle = styleList.find((s) => s.id === project.style_profile_id);
  const changed = status && status.decision === "approved" && !status.current;
  const reviewedChars = status?.reviewed?.characters ?? {};

  return (
    <div className="max-w-6xl">
      <Link href="/projects" className="text-sm text-zinc-500 hover:text-zinc-900">← Projects</Link>
      <h1 className="mb-4 mt-2 text-2xl font-semibold">{project.name}</h1>
      <ProjectTabs projectId={id} active="cast" />

      <div className="grid gap-8 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-8">
          <section>
            <h2 className="text-lg font-semibold">Visual style</h2>
            <form action={setProjectStyle.bind(null, id)} className="mt-3 flex flex-wrap items-center gap-2">
              <select name="style_profile_id" defaultValue={project.style_profile_id ?? ""} className="min-w-64 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm">
                <option value="">No style chosen</option>
                {styleList.filter((s) => !s.archived_at || s.id === project.style_profile_id).map((s) => (
                  <option key={s.id} value={s.id}>{s.current?.name}{s.archived_at ? " (archived)" : ""}</option>
                ))}
              </select>
              <button className="rounded-lg border border-zinc-300 px-3 py-2 text-sm">Use this style</button>
              {chosenStyle && <Link href={`/styles/${chosenStyle.id}`} className="text-sm underline">Open ({`version ${chosenStyle.current?.version_number}`})</Link>}
            </form>
            {styleList.length === 0 && <p className="mt-2 text-sm text-zinc-500">No style profiles yet. <Link href="/styles/new" className="underline">Create one</Link>.</p>}
          </section>

          <section>
            <h2 className="text-lg font-semibold">Cast</h2>
            <p className="text-sm text-zinc-500">Only characters in the cast can be used in this project&apos;s scenes and prompts.</p>
            <ul className="mt-3 grid gap-3 sm:grid-cols-2">
              {(cast ?? []).map((m) => {
                const c = byId.get(m.character_id as string);
                const images = c?.current?.reference_asset_ids ?? [];
                const reviewed = reviewedChars[m.character_id as string];
                return (
                  <li key={m.id as string} className="flex gap-3 rounded-2xl border border-zinc-200 bg-white p-3">
                    {images[0]
                      // eslint-disable-next-line @next/next/no-img-element
                      ? <img src={`/media/${images[0]}/thumbnail`} alt="" className="h-16 w-16 rounded-lg object-cover" />
                      : <div className="h-16 w-16 rounded-lg bg-zinc-100" />}
                    <div className="min-w-0 flex-1 text-sm">
                      <Link href={`/characters/${m.character_id}`} className="font-medium underline">{c?.current?.name ?? "Unknown"}</Link>
                      {m.role && <span className="text-zinc-500"> · {m.role as string}</span>}
                      <p className="text-xs text-zinc-500">Version {c?.current?.version_number} · {images.length} reference images</p>
                      {images.length === 0 && <p className="text-xs text-amber-700">Needs at least one reference image before production.</p>}
                      {c?.archived_at && <p className="text-xs text-red-600">Archived character</p>}
                      {reviewed && c && reviewed !== c.current_version_id && <p className="text-xs text-amber-700">Changed since approval</p>}
                      <form action={removeFromCast.bind(null, id, m.id as string)}><button className="text-xs text-zinc-500 underline">Remove from cast</button></form>
                    </div>
                  </li>
                );
              })}
              {(cast ?? []).length === 0 && <li className="text-sm text-zinc-500">Nobody in the cast yet.</li>}
            </ul>
            <form action={addToCast.bind(null, id)} className="mt-3 flex flex-wrap items-center gap-2">
              <select name="character_id" required className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm">
                {charList.filter((c) => !c.archived_at && !inCast.has(c.id)).map((c) => <option key={c.id} value={c.id}>{c.current?.name}</option>)}
              </select>
              <input name="role" maxLength={200} placeholder="Role (optional), e.g. narrator, hero" className="rounded-lg border border-zinc-300 px-3 py-2 text-sm" />
              <button className="rounded-lg border border-zinc-300 px-3 py-2 text-sm">Add to cast</button>
            </form>
          </section>
        </div>

        <aside className="space-y-3 rounded-2xl border border-zinc-200 bg-white p-5">
          <div className="flex items-center gap-2">
            <p className="text-sm font-semibold">Stage 4 — Character and visual style</p>
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${DECISION_STYLE[decision]}`}>{DECISIONS[decision]}</span>
          </div>
          {changed && (
            <p className="rounded-lg bg-amber-50 p-2 text-sm text-amber-800">
              The style or cast has changed since it was approved on {new Date(status.decided_at).toLocaleString()}. Approve again to confirm the new versions.
            </p>
          )}
          {status?.decision === "approved" && status.current && <p className="text-sm text-green-700">Approved; the style and cast are unchanged since.</p>}
          <p className="text-xs text-zinc-500">A decision records the exact style and character versions you reviewed. Approving needs a style and at least one cast member.</p>
          <ApprovalForm projectId={id} stage="character_style" returnTo={`/projects/${id}/cast`} />
        </aside>
      </div>
    </div>
  );
}
