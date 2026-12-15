import Link from "next/link";
import { VersionForm } from "@/components/version-form";
import { CHARACTER_FIELDS } from "@/lib/characters";
import { createCharacter } from "../actions";

export default function NewCharacterPage() {
  return (
    <div className="max-w-2xl">
      <Link href="/characters" className="text-sm text-zinc-500 hover:text-zinc-900">← Characters</Link>
      <h1 className="mb-6 mt-2 text-2xl font-semibold">New character</h1>
      <VersionForm action={createCharacter} fields={CHARACTER_FIELDS} values={{}} submitLabel="Create character" />
      <p className="mt-3 text-xs text-zinc-500">You can add reference images after creating the character.</p>
    </div>
  );
}
