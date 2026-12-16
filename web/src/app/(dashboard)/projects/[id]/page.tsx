import Link from "next/link";
import { ProjectTabs } from "@/components/project-tabs";
import { notFound } from "next/navigation";
import { z } from "zod";
import { PROJECT_STATUSES, type Project } from "@/lib/projects";
import { createClient } from "@/lib/supabase/server";
import { setArchived, updateProject } from "../actions";
import { ProjectForm } from "../project-form";

type AuditRow = { id: number; action: string; created_at: string; details: Record<string, unknown> };

export default async function ProjectPage({ params }: PageProps<"/projects/[id]">) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  const supabase = await createClient();
  const { data } = await supabase.from("projects").select("*").eq("id", id).maybeSingle();
  if (!data) notFound();
  const project = data as Project;

  const { data: history } = await supabase
    .from("audit_logs")
    .select("id, action, created_at, details")
    .eq("entity_type", "project")
    .eq("entity_id", id)
    .order("created_at", { ascending: false })
    .limit(20);

  const archived = project.status === "archived";
  const toggle = setArchived.bind(null, project.id, !archived);

  return (
    <div className="max-w-5xl">
      <Link href="/projects" className="text-sm text-zinc-500 hover:text-zinc-900">← Projects</Link>
      <div className="mb-6 mt-2 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">{project.name}</h1>
          <p className="text-sm text-zinc-500">{PROJECT_STATUSES[project.status]}</p>
        </div>
        <form action={toggle}>
          <button type="submit" className="rounded-lg border border-zinc-300 bg-white px-4 py-2 text-sm hover:bg-zinc-50">
            {archived ? "Restore project" : "Archive project"}
          </button>
        </form>
      </div>
      <ProjectTabs projectId={project.id} active="details" />

      <div className="grid gap-8 lg:grid-cols-[1fr_18rem]">
        <ProjectForm action={updateProject.bind(null, project.id)} project={project} submitLabel="Save changes" />
        <section>
          <h2 className="text-sm font-semibold">History</h2>
          <ol className="mt-3 space-y-3 text-sm">
            {((history ?? []) as AuditRow[]).map((h) => (
              <li key={h.id} className="rounded-lg border border-zinc-200 bg-white p-3">
                <p className="font-medium">{h.action.replace("project.", "")}</p>
                <p className="text-xs text-zinc-500">{new Date(h.created_at).toLocaleString()}</p>
                {h.action === "project.updated" && (
                  <p className="mt-1 text-xs text-zinc-600">{Object.keys(h.details).join(", ")}</p>
                )}
              </li>
            ))}
          </ol>
          <p className="mt-3 text-xs text-zinc-500">Projects are archived, never deleted.</p>
        </section>
      </div>
    </div>
  );
}
