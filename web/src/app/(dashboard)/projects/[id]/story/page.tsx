import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ApprovalForm } from "@/components/approval-form";
import { ProjectTabs } from "@/components/project-tabs";
import { ResearchBadge } from "@/components/research-badge";
import { VersionForm } from "@/components/version-form";
import { VersionHistory } from "@/components/version-history";
import { DECISION_STYLE, DECISIONS, type Decision } from "@/lib/control";
import { type Beat, beatsText, CONCEPT_FIELDS, CONCEPT_HISTORY_FIELDS, OUTLINE_HISTORY_FIELDS, type Structure, STRUCTURES } from "@/lib/story";
import { createClient } from "@/lib/supabase/server";
import type { VersionRow } from "@/lib/versions";
import { recordOriginalityReview, restoreConcept, restoreOutline, saveConcept, saveOutline } from "./actions";
import { OriginalityForm } from "./originality-form";
import { OutlineEditor } from "./outline-editor";

type Review = {
  id: string; concept_version_id: string; decision: "passed" | "needs_work"; similar_works_checked: string;
  differences: string; notes: string; created_at: string;
};

export default async function StoryPage({ params, searchParams }: PageProps<"/projects/[id]/story">) {
  const { id } = await params;
  const { cv, ov } = await searchParams;
  if (!z.uuid().safeParse(id).success) notFound();
  const supabase = await createClient();
  const [{ data: project }, { data: concept }, { data: outline }, { data: chars }, { data: sources }, { data: stage }] = await Promise.all([
    supabase.from("projects").select("id, name").eq("id", id).maybeSingle(),
    supabase.from("story_concepts").select("id, current_version_id").eq("project_id", id).is("archived_at", null).order("created_at").limit(1).maybeSingle(),
    supabase.from("outlines").select("id, current_version_id").eq("project_id", id).is("archived_at", null).order("created_at").limit(1).maybeSingle(),
    supabase.from("characters").select("id, current:character_versions!characters_current_fk(name)").is("archived_at", null),
    supabase.from("research_sources").select("id, title").eq("project_id", id).is("archived_at", null).order("title"),
    supabase.from("approvals").select("decision, comments, created_at").eq("project_id", id).eq("stage", "research_concept")
      .is("subject_type", null).order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  if (!project) notFound();

  const [{ data: cvs }, { data: ovs }] = await Promise.all([
    concept ? supabase.from("story_concept_versions").select("*").eq("story_concept_id", concept.id).order("version_number", { ascending: false }) : Promise.resolve({ data: [] }),
    outline ? supabase.from("outline_versions").select("*").eq("outline_id", outline.id).order("version_number", { ascending: false }) : Promise.resolve({ data: [] }),
  ]);
  const conceptVersions = (cvs ?? []) as VersionRow[];
  const currentConcept = conceptVersions.find((v) => v.id === concept?.current_version_id) ?? conceptVersions[0];
  const outlineVersions: VersionRow[] = ((ovs ?? []) as VersionRow[]).map((v) => ({
    ...v, structure: STRUCTURES[v.structure as Structure]?.label ?? v.structure, beats_text: beatsText(v.beats as Beat[]),
    _structure: v.structure,
  }));
  const currentOutline = outlineVersions.find((v) => v.id === outline?.current_version_id) ?? outlineVersions[0];
  const { data: reviews } = currentConcept
    ? await supabase.from("originality_reviews").select("*").eq("project_id", id).order("created_at", { ascending: false })
    : { data: [] };
  const allReviews = (reviews ?? []) as Review[];
  const currentReview = allReviews.find((r) => r.concept_version_id === currentConcept?.id);
  const versionNo = new Map(conceptVersions.map((v) => [v.id, v.version_number]));

  const characters = ((chars ?? []) as unknown as { id: string; current: { name: string } | null }[]);
  const names = new Map(characters.map((c) => [c.id, c.current?.name ?? "Unnamed"]));
  const titles = new Map((sources ?? []).map((s) => [s.id as string, s.title as string]));
  const readable = conceptVersions.map((v) => ({
    ...v,
    character_ids: ((v.character_ids as string[]) ?? []).map((c) => names.get(c) ?? "Archived character"),
    research_source_ids: ((v.research_source_ids as string[]) ?? []).map((s) => titles.get(s) ?? "Archived source"),
  }));
  const chosenChars = new Set((currentConcept?.character_ids as string[]) ?? []);
  const chosenSources = new Set((currentConcept?.research_source_ids as string[]) ?? []);
  const stageDecision = (stage?.decision ?? "pending_review") as Decision;
  const ready = currentReview?.decision === "passed";

  return (
    <div className="max-w-6xl">
      <Link href="/projects" className="text-sm text-zinc-500 hover:text-zinc-900">← Projects</Link>
      <h1 className="mb-4 mt-2 text-2xl font-semibold">{project.name}</h1>
      <ProjectTabs projectId={id} active="story" />

      <section className="mb-10">
        <h2 className="text-lg font-semibold">Story concept</h2>
        <p className="mb-4 text-sm text-zinc-500">{currentConcept ? `Version ${currentConcept.version_number}` : "Not started yet."}</p>
        <div className="grid gap-8 lg:grid-cols-[1fr_22rem]">
          <VersionForm key={currentConcept?.id ?? "new"} action={saveConcept.bind(null, id)} fields={CONCEPT_FIELDS} values={currentConcept ?? {}}
            submitLabel={currentConcept ? "Save as new version" : "Create concept"}>
            <fieldset>
              <legend className="text-sm font-medium">Characters</legend>
              <div className="mt-1 flex flex-wrap gap-3">
                {characters.map((c) => (
                  <label key={c.id} className="flex items-center gap-2 text-sm"><input type="checkbox" name="character_ids" value={c.id} defaultChecked={chosenChars.has(c.id)} />{c.current?.name}</label>
                ))}
                {characters.length === 0 && <span className="text-sm text-zinc-500">No characters yet.</span>}
              </div>
            </fieldset>
            <fieldset>
              <legend className="flex items-center gap-2 text-sm font-medium">Research used for facts <ResearchBadge /></legend>
              <div className="mt-1 max-h-36 space-y-1 overflow-y-auto">
                {(sources ?? []).map((s) => (
                  <label key={s.id} className="flex items-center gap-2 text-sm"><input type="checkbox" name="research_source_ids" value={s.id} defaultChecked={chosenSources.has(s.id)} />{s.title}</label>
                ))}
                {(sources ?? []).length === 0 && <span className="text-sm text-zinc-500">No research linked to this project.</span>}
              </div>
            </fieldset>
          </VersionForm>
          {conceptVersions.length > 0 && (
            <VersionHistory versions={readable} currentId={concept?.current_version_id ?? null} fields={CONCEPT_HISTORY_FIELDS}
              baseHref={`/projects/${id}/story`} viewing={cv ? Number(cv) : undefined} restore={restoreConcept.bind(null, id)} viewParam="cv" />
          )}
        </div>
      </section>

      <section className="mb-10">
        <h2 className="text-lg font-semibold">Outline</h2>
        <p className="mb-4 text-sm text-zinc-500">{currentOutline ? `Version ${currentOutline.version_number}` : "Pick a structure and fill in the beats."}</p>
        <div className="grid gap-8 lg:grid-cols-[1fr_22rem]">
          <OutlineEditor key={currentOutline?.id ?? "new"} action={saveOutline.bind(null, id)}
            initial={currentOutline ? { title: String(currentOutline.title), structure: currentOutline._structure as Structure, beats: currentOutline.beats as Beat[] } : null} />
          {outlineVersions.length > 0 && (
            <VersionHistory versions={outlineVersions} currentId={outline?.current_version_id ?? null} fields={OUTLINE_HISTORY_FIELDS}
              baseHref={`/projects/${id}/story`} viewing={ov ? Number(ov) : undefined} restore={restoreOutline.bind(null, id)} viewParam="ov" />
          )}
        </div>
      </section>

      <section className="mb-10">
        <h2 className="text-lg font-semibold">Originality review and approval</h2>
        <div className="mt-4 grid gap-8 lg:grid-cols-2">
          <div className="space-y-4">
            {currentConcept ? (
              <OriginalityForm action={recordOriginalityReview.bind(null, id)} conceptVersionId={currentConcept.id} versionNumber={currentConcept.version_number} />
            ) : <p className="text-sm text-zinc-500">Create a concept first.</p>}
            <ol className="space-y-2 text-sm">
              {allReviews.map((r) => (
                <li key={r.id} className="rounded-lg border border-zinc-200 bg-white p-3">
                  <span className={r.decision === "passed" ? "font-medium text-green-700" : "font-medium text-amber-700"}>{r.decision === "passed" ? "Passed" : "Needs work"}</span>
                  <span className="text-xs text-zinc-500"> · concept v{versionNo.get(r.concept_version_id) ?? "?"} · {new Date(r.created_at).toLocaleString()}</span>
                  {r.differences && <p className="mt-1 text-xs text-zinc-600">Differs: {r.differences}</p>}
                </li>
              ))}
            </ol>
          </div>
          <div className="space-y-3 rounded-2xl border border-zinc-200 bg-white p-5">
            <div className="flex items-center gap-2">
              <p className="text-sm font-semibold">Stage 1 — Research and story concept</p>
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${DECISION_STYLE[stageDecision]}`}>{DECISIONS[stageDecision]}</span>
            </div>
            <p className="text-sm text-zinc-600">
              {ready ? "The current concept version has a passed originality review, so it can be approved."
                : "Approval needs a passed originality review of the current concept version. Saving a new concept version needs a new review."}
            </p>
            <ApprovalForm projectId={id} stage="research_concept" returnTo={`/projects/${id}/story`} />
          </div>
        </div>
      </section>
    </div>
  );
}
