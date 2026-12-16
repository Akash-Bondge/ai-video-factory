"use client";

import Link from "next/link";
import { useActionState, useMemo, useState } from "react";
import type { ComposeState } from "@/app/(dashboard)/storyboards/actions";
import { fillPrompt, PROMPT_VARIABLES } from "@/lib/prompt-fill";

type Template = { id: string; name: string; body: string; version_number: number };

export function PromptComposer({ action, templates, values, negative, warnings }: {
  action: (p: ComposeState, f: FormData) => Promise<ComposeState>;
  templates: Template[];
  values: Record<string, string>;
  negative: string;
  warnings: string[];
}) {
  const [state, formAction, pending] = useActionState<ComposeState, FormData>(action, {});
  const [templateId, setTemplateId] = useState(templates[0]?.id ?? "");
  const template = templates.find((t) => t.id === templateId);
  const filled = useMemo(() => (template ? fillPrompt(template.body, values) : null), [template, values]);
  const [text, setText] = useState(filled?.text ?? "");
  const [showVars, setShowVars] = useState(false);

  if (templates.length === 0) {
    return (
      <p className="text-sm text-zinc-500">
        No prompt templates yet. <Link href="/prompts/new?kind=prompt" className="underline">Create one</Link> using placeholders such as{" "}
        <code>{"{shot_size}"}</code>, <code>{"{characters}"}</code>, <code>{"{style_visual}"}</code>.
      </p>
    );
  }
  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="prompt_version_id" value={templateId} />
      <div className="flex flex-wrap items-center gap-2">
        <select value={templateId} onChange={(e) => {
          setTemplateId(e.target.value);
          const t = templates.find((x) => x.id === e.target.value);
          setText(t ? fillPrompt(t.body, values).text : "");
        }} className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm" aria-label="Prompt template">
          {templates.map((t) => <option key={t.id} value={t.id}>{t.name} (v{t.version_number})</option>)}
        </select>
        <button type="button" onClick={() => setText(filled?.text ?? "")} className="rounded-lg border border-zinc-300 px-3 py-2 text-sm">Refill from template</button>
        <button type="button" onClick={() => setShowVars((v) => !v)} className="text-xs underline">{showVars ? "Hide" : "Show"} variables</button>
      </div>
      {showVars && (
        <dl className="grid gap-x-4 gap-y-1 rounded-lg bg-zinc-50 p-3 text-xs sm:grid-cols-2">
          {Object.entries(PROMPT_VARIABLES).map(([k, label]) => (
            <div key={k}><dt className="inline font-mono">{`{${k}}`}</dt> <dd className="inline text-zinc-500">{label}{values[k] ? "" : " (empty)"}</dd></div>
          ))}
        </dl>
      )}
      {filled && (filled.empty.length > 0 || filled.unknown.length > 0) && (
        <div className="rounded-lg bg-amber-50 p-2 text-xs text-amber-800">
          {filled.empty.length > 0 && <p>Empty for this scene, left as placeholders: {filled.empty.map((v) => `{${v}}`).join(", ")}</p>}
          {filled.unknown.length > 0 && <p>Not a known variable: {filled.unknown.map((v) => `{${v}}`).join(", ")}</p>}
        </div>
      )}
      {warnings.map((w) => <p key={w} className="rounded-lg bg-amber-50 p-2 text-xs text-amber-800">{w}</p>)}
      <textarea name="generation_prompt" value={text} onChange={(e) => setText(e.target.value)} rows={6} maxLength={10000}
        aria-label="Composed prompt" className="w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-xs" />
      <label className="block text-sm font-medium">Avoid (negative prompt)
        <textarea name="negative_prompt" defaultValue={negative} rows={2} maxLength={5000} className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm" />
      </label>
      <div className="flex items-center gap-3">
        <button disabled={pending} className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-60">{pending ? "Saving…" : "Save prompt into scene (new version)"}</button>
        {!pending && state.error && <p role="alert" className="text-sm text-red-600">{state.error}</p>}
        {!pending && state.saved && <p role="status" className="text-sm text-green-700">Saved as version {state.saved}</p>}
      </div>
      <p className="text-xs text-zinc-500">Built from the scene&apos;s saved version, the project&apos;s style and the scene&apos;s characters. Save the scene first if you changed it above.</p>
    </form>
  );
}
