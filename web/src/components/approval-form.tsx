"use client";

import { useActionState } from "react";
import { recordApproval, type ApprovalState } from "@/app/(dashboard)/approvals/actions";
import { DECISIONS } from "@/lib/control";

type Props = {
  projectId: string;
  stage: string;
  subjectType?: "scene" | "character" | "storyboard" | "script";
  subjectId?: string;
  returnTo: string;
  compact?: boolean;
};

export function ApprovalForm({ projectId, stage, subjectType, subjectId, returnTo, compact }: Props) {
  const [state, action, pending] = useActionState<ApprovalState, FormData>(recordApproval, {});
  return (
    <form action={action} className={compact ? "flex flex-wrap items-center gap-2" : "space-y-2"}>
      <input type="hidden" name="project_id" value={projectId} />
      <input type="hidden" name="stage" value={stage} />
      <input type="hidden" name="subject_type" value={subjectType ?? ""} />
      <input type="hidden" name="subject_id" value={subjectId ?? ""} />
      <input type="hidden" name="return_to" value={returnTo} />
      <select name="decision" defaultValue="approved" className="rounded-lg border border-zinc-300 bg-white px-2 py-1.5 text-sm">
        {Object.entries(DECISIONS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
      <input
        name="comments"
        maxLength={5000}
        placeholder="Comment (required to reject or request changes)"
        className={`${compact ? "min-w-48 flex-1" : "w-full"} rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm`}
      />
      <button disabled={pending} className="rounded-lg bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-60">
        {pending ? "Saving…" : "Record decision"}
      </button>
      {!pending && state.error && <p role="alert" className="w-full text-sm text-red-600">{state.error}</p>}
      {!pending && state.saved && <p role="status" className="text-sm text-green-700">Recorded</p>}
    </form>
  );
}
