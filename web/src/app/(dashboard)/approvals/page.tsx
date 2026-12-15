import Link from "next/link";
import { ApprovalForm } from "@/components/approval-form";
import { APPROVAL_STAGES, type ApprovalStage, DECISION_STYLE, DECISIONS, type Decision } from "@/lib/control";
import { createClient } from "@/lib/supabase/server";

type Approval = {
  id: string;
  stage: ApprovalStage;
  decision: Decision;
  comments: string;
  subject_type: string | null;
  subject_id: string | null;
  created_at: string;
};
type PendingScene = {
  id: string;
  approval_status: Decision;
  storyboard: { id: string; title: string; project_id: string } | null;
  current: { title: string; version_number: number } | null;
};

export default async function ApprovalsPage({ searchParams }: PageProps<"/approvals">) {
  const { project } = await searchParams;
  const supabase = await createClient();
  const { data: projects } = await supabase.from("projects").select("id, name").is("archived_at", null).order("name");
  const list = projects ?? [];
  const selected = list.find((p) => p.id === project) ?? list[0];

  if (!selected) {
    return (
      <div className="max-w-4xl">
        <h1 className="text-2xl font-semibold">Review & Approvals</h1>
        <p className="mt-4 text-sm text-zinc-500"><Link href="/projects/new" className="underline">Create a project</Link> first.</p>
      </div>
    );
  }

  const [{ data: approvals }, { data: scenes }] = await Promise.all([
    supabase.from("approvals").select("*").eq("project_id", selected.id).order("created_at", { ascending: false }),
    supabase
      .from("scenes")
      .select("id, approval_status, storyboard:storyboards!inner(id, title, project_id), current:scene_versions!scenes_current_fk(title, version_number)")
      .eq("storyboard.project_id", selected.id)
      .is("archived_at", null)
      .neq("approval_status", "approved")
      .order("position"),
  ]);
  const all = (approvals ?? []) as Approval[];
  const stageRecords = all.filter((a) => !a.subject_type);
  const latest = (stage: ApprovalStage) => stageRecords.find((a) => a.stage === stage);
  const pending = (scenes ?? []) as unknown as PendingScene[];
  const returnTo = `/approvals?project=${selected.id}`;

  return (
    <div className="max-w-5xl">
      <h1 className="text-2xl font-semibold">Review & Approvals</h1>
      <p className="mt-1 text-sm text-zinc-500">Every decision is kept with the reviewer, date and comment. Nothing moves to a paid stage without approval.</p>
      <div className="mt-4 flex flex-wrap gap-2 text-sm">
        {list.map((p) => (
          <Link key={p.id} href={`/approvals?project=${p.id}`}
            className={`rounded-full border px-3 py-1 ${p.id === selected.id ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-300 bg-white"}`}>
            {p.name}
          </Link>
        ))}
      </div>

      <section className="mt-6">
        <h2 className="text-sm font-semibold">Stages</h2>
        <ul className="mt-3 space-y-3">
          {(Object.keys(APPROVAL_STAGES) as ApprovalStage[]).map((stage) => {
            const last = latest(stage);
            const decision: Decision = last?.decision ?? "pending_review";
            return (
              <li key={stage} className="rounded-2xl border border-zinc-200 bg-white p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-medium">{APPROVAL_STAGES[stage]}</p>
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${DECISION_STYLE[decision]}`}>{DECISIONS[decision]}</span>
                </div>
                {last && (
                  <p className="mt-1 text-xs text-zinc-500">
                    {new Date(last.created_at).toLocaleString()}{last.comments ? ` — “${last.comments}”` : ""}
                  </p>
                )}
                {stage === "scene" && (
                  <p className="mt-1 text-xs text-zinc-500">
                    {pending.length === 0 ? "All scenes approved (or none yet)." : `${pending.length} scene(s) waiting — see below.`}
                  </p>
                )}
                <div className="mt-3"><ApprovalForm compact projectId={selected.id} stage={stage} returnTo={returnTo} /></div>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="mt-8">
        <h2 className="text-sm font-semibold">Scenes waiting for approval</h2>
        <ul className="mt-3 space-y-2">
          {pending.map((s) => (
            <li key={s.id} className="rounded-2xl border border-zinc-200 bg-white p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Link href={`/storyboards/${s.storyboard?.id}/scenes/${s.id}`} className="font-medium hover:underline">
                  {s.current?.title} <span className="text-xs font-normal text-zinc-500">· v{s.current?.version_number} · {s.storyboard?.title}</span>
                </Link>
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${DECISION_STYLE[s.approval_status]}`}>{DECISIONS[s.approval_status]}</span>
              </div>
              <div className="mt-3"><ApprovalForm compact projectId={selected.id} stage="scene" subjectType="scene" subjectId={s.id} returnTo={returnTo} /></div>
            </li>
          ))}
          {pending.length === 0 && <li className="text-sm text-zinc-500">Nothing waiting.</li>}
        </ul>
      </section>

      <section className="mt-8">
        <h2 className="text-sm font-semibold">Decision history</h2>
        <ol className="mt-3 divide-y divide-zinc-100 rounded-2xl border border-zinc-200 bg-white text-sm">
          {all.map((a) => (
            <li key={a.id} className="flex flex-wrap justify-between gap-2 px-5 py-3">
              <span>
                <span className={`mr-2 rounded-full px-2 py-0.5 text-xs ${DECISION_STYLE[a.decision]}`}>{DECISIONS[a.decision]}</span>
                {APPROVAL_STAGES[a.stage]}{a.subject_type ? ` (${a.subject_type})` : ""}{a.comments ? ` — “${a.comments}”` : ""}
              </span>
              <span className="text-xs text-zinc-500">{new Date(a.created_at).toLocaleString()}</span>
            </li>
          ))}
          {all.length === 0 && <li className="px-5 py-3 text-zinc-500">No decisions yet.</li>}
        </ol>
      </section>
    </div>
  );
}
