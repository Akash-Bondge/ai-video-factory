"use client";

import { useState, useTransition } from "react";
import type { BreakdownState } from "./actions";

export function BreakdownButton({ action, approved }: { action: () => Promise<BreakdownState>; approved: boolean }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="space-y-2">
      <button disabled={!approved || pending} onClick={() => start(async () => { const r = await action(); if (r?.error) setError(r.error); })}
        className="w-full rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-40">
        {pending ? "Creating scenes…" : "Create scene breakdown"}
      </button>
      <p className="text-xs text-zinc-500">
        {approved ? "Makes a new storyboard with one scene per scene heading. Running it again makes another storyboard; nothing is overwritten."
          : "Available once the current script version is approved."}
      </p>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    </div>
  );
}
