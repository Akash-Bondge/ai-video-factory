import Link from "next/link";
import { createProject } from "../actions";
import { ProjectForm } from "../project-form";

export default function NewProjectPage() {
  return (
    <div>
      <Link href="/projects" className="text-sm text-zinc-500 hover:text-zinc-900">← Projects</Link>
      <h1 className="mb-6 mt-2 text-2xl font-semibold">New project</h1>
      <ProjectForm action={createProject} submitLabel="Create project" />
    </div>
  );
}
