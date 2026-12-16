"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export const SECTIONS = [
  { href: "/", label: "Overview", ready: true },
  { href: "/projects", label: "Projects", ready: true },
  { href: "/ideas", label: "Ideas", ready: true },
  { href: "/research", label: "Research", ready: true },
  { href: "/references", label: "Reference Library", ready: true },
  { href: "/characters", label: "Characters", ready: true },
  { href: "/styles", label: "Style Profiles", ready: true },
  { href: "/storyboards", label: "Storyboards & Scenes", ready: true },
  { href: "/prompts", label: "Prompts & Templates", ready: true },
  { href: "/approvals", label: "Review & Approvals", ready: true },
  { href: "/jobs", label: "Jobs", ready: true },
  { href: "/usage", label: "Usage & Budget", ready: true },
  { href: "/settings", label: "Settings", ready: true },
] as const;

export function Nav() {
  const path = usePathname();
  return (
    <nav className="space-y-1">
      {SECTIONS.map((s) => {
        const active = s.href === "/" ? path === "/" : path === s.href || path.startsWith(`${s.href}/`);
        return (
          <Link
            key={s.href}
            href={s.href}
            className={`flex items-center justify-between rounded-lg px-3 py-2 text-sm ${
              active ? "bg-zinc-900 text-white" : "text-zinc-700 hover:bg-zinc-100"
            }`}
          >
            <span>{s.label}</span>
            {!s.ready && (
              <span className={`text-[10px] uppercase tracking-wide ${active ? "text-zinc-300" : "text-zinc-400"}`}>
                Soon
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
