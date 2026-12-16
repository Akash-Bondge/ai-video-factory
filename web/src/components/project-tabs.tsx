import Link from "next/link";

const TABS = [
  { key: "details", label: "Details", href: (id: string) => `/projects/${id}` },
  { key: "research", label: "Research", href: (id: string) => `/research?project=${id}` },
  { key: "story", label: "Story", href: (id: string) => `/projects/${id}/story` },
  { key: "script", label: "Script", href: (id: string) => `/projects/${id}/script` },
  { key: "cast", label: "Style & cast", href: (id: string) => `/projects/${id}/cast` },
  { key: "production", label: "Production", href: (id: string) => `/projects/${id}/production` },
  { key: "approvals", label: "Approvals", href: (id: string) => `/approvals?project=${id}` },
] as const;

export function ProjectTabs({ projectId, active }: { projectId: string; active: (typeof TABS)[number]["key"] }) {
  return (
    <nav className="mb-6 flex gap-1 border-b border-zinc-200 text-sm">
      {TABS.map((t) => (
        <Link key={t.key} href={t.href(projectId)}
          className={`-mb-px border-b-2 px-3 py-2 ${t.key === active ? "border-zinc-900 font-medium" : "border-transparent text-zinc-500 hover:text-zinc-900"}`}>
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
