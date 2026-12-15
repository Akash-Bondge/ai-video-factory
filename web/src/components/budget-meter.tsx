import { type BudgetStatus, budgetLevel, usd } from "@/lib/control";

export function BudgetMeter({ budget }: { budget: BudgetStatus | null }) {
  const limit = Number(budget?.monthly_limit_usd ?? 0);
  const spent = Number(budget?.spent_this_month_usd ?? 0);
  const held = Number(budget?.held_usd ?? 0);
  const level = budgetLevel(budget);
  const pct = limit > 0 ? Math.min(100, ((spent + held) / limit) * 100) : 100;
  const bar = level === "limit" ? "bg-red-500" : level === "warning" ? "bg-amber-500" : "bg-green-600";
  return (
    <div className="rounded-2xl border border-zinc-200 bg-white p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm font-semibold">This month</p>
        <p className="text-sm text-zinc-600">{usd(spent)} spent · {usd(held)} reserved · {usd(budget?.remaining_usd)} left of {usd(limit)}</p>
      </div>
      <div className="mt-3 h-3 overflow-hidden rounded-full bg-zinc-100">
        <div className={`h-full ${bar}`} style={{ width: `${pct}%` }} />
      </div>
      {level === "warning" && <p role="alert" className="mt-2 text-sm text-amber-700">Over {Math.round(Number(budget?.alert_threshold) * 100)}% of the monthly limit used.</p>}
      {level === "limit" && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {limit <= 0 ? "No monthly limit set: all paid operations are blocked." : "Monthly limit reached: new paid operations are blocked."}
        </p>
      )}
    </div>
  );
}
