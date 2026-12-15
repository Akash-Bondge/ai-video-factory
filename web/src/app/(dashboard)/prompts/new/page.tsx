import Link from "next/link";
import { VersionForm } from "@/components/version-form";
import { isKind, KINDS } from "@/lib/prompts";
import { createEntry } from "../actions";

export default async function NewEntryPage({ searchParams }: PageProps<"/prompts/new">) {
  const { kind } = await searchParams;
  const k = typeof kind === "string" && isKind(kind) ? kind : "prompt";
  return (
    <div className="max-w-2xl">
      <Link href="/prompts" className="text-sm text-zinc-500 hover:text-zinc-900">← Prompts & Templates</Link>
      <h1 className="mb-6 mt-2 text-2xl font-semibold">New {KINDS[k].label.toLowerCase()}</h1>
      <VersionForm action={createEntry.bind(null, k)} fields={KINDS[k].fields} values={{}} submitLabel={`Create ${KINDS[k].label.toLowerCase()}`} />
    </div>
  );
}
