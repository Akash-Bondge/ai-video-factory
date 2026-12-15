import type { Field } from "@/lib/versions";

export const KINDS = {
  prompt: {
    label: "Prompt",
    shell: "prompts",
    versions: "prompt_versions",
    fk: "prompt_id",
    currentFk: "prompts_current_fk",
    fields: [
      { key: "name", label: "Name" },
      { key: "purpose", label: "Purpose", long: true },
      { key: "body", label: "Prompt text (use {placeholders} for variables)", long: true },
    ] as Field[],
  },
  template: {
    label: "Template",
    shell: "templates",
    versions: "template_versions",
    fk: "template_id",
    currentFk: "templates_current_fk",
    fields: [
      { key: "name", label: "Name" },
      { key: "description", label: "Description", long: true },
      { key: "body", label: "Template content", long: true },
    ] as Field[],
  },
} as const;
export type Kind = keyof typeof KINDS;
export const isKind = (k: string): k is Kind => k === "prompt" || k === "template";

/** {subject} style placeholders found in a prompt body. */
export const variablesIn = (body: string) => [...new Set([...body.matchAll(/\{([a-z_][a-z0-9_]{0,40})\}/gi)].map((m) => m[1]))].slice(0, 50);
