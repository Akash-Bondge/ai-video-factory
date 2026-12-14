import Link from "next/link";
import { PROJECT_STATUSES, VIDEO_FORMATS, formatDuration, type Project } from "@/lib/projects";
import { createClient } from "@/lib/supabase/server";

export default async function ProjectsPage({ searchParams }: PageProps<"/projects">) {
  const { show } = await searchParams;
  const showArchived = show === "archived";

  const supabase = await createClient();
  let query = supabase.from("projects").select("*").order("updated_at", { ascending: false });
  query = showArchived ? query.eq("status", "archived") : query.neq("status", "archived");
  const { data, error } = await query;
  const projects = (data ?? []) as Project[];

  return (
    <div className="max-w-5xl">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Projects</h1>
        <Link href="/projects/new" className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white">
          New project
        </Link>
      </div>
      <div className="mt-4 flex gap-4 text-sm">
        <Link href="/projects" className={showArchived ? "text-zinc-500" : "font-medium"}>Active</Link>
        <Link href="/projects?show=archived" className={showArchived ? "font-medium" : "text-zinc-500"}>Archived</Link>
      </div>

      {error && <p className="mt-6 text-sm text-red-600">Projects could not be loaded.</p>}

      {!error && projects.length === 0 && (
        <div className="mt-6 rounded-2xl border border-dashed border-zinc-300 bg-white p-8 text-center text-sm text-zinc-500">
          {showArchived ? "No archived projects." : "No projects yet. Create your first one."}
        </div>
      )}

      {projects.length > 0 && (
        <div className="mt-6 overflow-hidden rounded-2xl border border-zinc-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-zinc-200 bg-zinc-50 text-xs uppercase tracking-wide text-zinc-500">
              <tr>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Format</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Duration</th>
                <th className="px-4 py-3">Updated</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {projects.map((p) => (
                <tr key={p.id} className="hover:bg-zinc-50">
                  <td className="px-4 py-3 font-medium">
                    <Link href={`/projects/${p.id}`} className="hover:underline">{p.name}</Link>
                  </td>
                  <td className="px-4 py-3 text-zinc-600">{VIDEO_FORMATS[p.video_format]}</td>
                  <td className="px-4 py-3">{PROJECT_STATUSES[p.status]}</td>
                  <td className="px-4 py-3 text-zinc-600">{formatDuration(p.target_duration_seconds)}</td>
                  <td className="px-4 py-3 text-zinc-600">{new Date(p.updated_at).toLocaleDateString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
