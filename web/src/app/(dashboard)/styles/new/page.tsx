import Link from "next/link";
import { VersionForm } from "@/components/version-form";
import { STYLE_FIELDS } from "@/lib/styles";
import { createStyle } from "../actions";

export default function NewStylePage() {
  return (
    <div className="max-w-3xl">
      <Link href="/styles" className="text-sm text-zinc-500 hover:text-zinc-900">← Style profiles</Link>
      <h1 className="mb-6 mt-2 text-2xl font-semibold">New style profile</h1>
      <VersionForm action={createStyle} fields={STYLE_FIELDS} values={{}} submitLabel="Create style profile" />
    </div>
  );
}
