export const APPROVAL_STAGES = {
  research_concept: "1. Research and story concept",
  script: "2. Script",
  storyboard: "3. Storyboard",
  character_style: "4. Character and visual style",
  scene: "5. Individual scenes",
  final_render: "6. Final video render",
  youtube_metadata: "7. YouTube metadata",
  final_publishing: "8. Final publishing",
} as const;
export type ApprovalStage = keyof typeof APPROVAL_STAGES;

export const DECISIONS = {
  pending_review: "Pending review",
  approved: "Approved",
  changes_requested: "Changes requested",
  rejected: "Rejected",
} as const;
export type Decision = keyof typeof DECISIONS;

export const DECISION_STYLE: Record<Decision, string> = {
  pending_review: "bg-zinc-100 text-zinc-700",
  approved: "bg-green-100 text-green-800",
  changes_requested: "bg-amber-100 text-amber-800",
  rejected: "bg-red-100 text-red-800",
};

export const JOB_STATUS_STYLE: Record<string, string> = {
  queued: "bg-zinc-100 text-zinc-700",
  running: "bg-blue-100 text-blue-800",
  paused: "bg-zinc-200 text-zinc-700",
  succeeded: "bg-green-100 text-green-800",
  failed: "bg-red-100 text-red-800",
  cancelled: "bg-zinc-100 text-zinc-500",
  blocked: "bg-amber-100 text-amber-800",
};

export const usd = (n: number | string | null | undefined) =>
  n === null || n === undefined ? "—" : `$${Number(n).toFixed(2)}`;

export type BudgetStatus = {
  monthly_limit_usd: number;
  per_video_limit_usd: number | null;
  alert_threshold: number;
  spent_this_month_usd: number;
  held_usd: number;
  remaining_usd: number;
};

/** "ok" | "warning" (past the alert threshold) | "limit" (at or over the limit). */
export function budgetLevel(b: BudgetStatus | null): "ok" | "warning" | "limit" {
  if (!b || Number(b.monthly_limit_usd) <= 0) return "limit";
  const used = (Number(b.spent_this_month_usd) + Number(b.held_usd)) / Number(b.monthly_limit_usd);
  if (used >= 1) return "limit";
  return used >= Number(b.alert_threshold) ? "warning" : "ok";
}
