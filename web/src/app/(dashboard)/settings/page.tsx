import Link from "next/link";
import { storageStatus } from "@/lib/storage";
import { createClient } from "@/lib/supabase/server";
import { updateProvider } from "./actions";
import { ProviderForm } from "./provider-form";

type Backup = { id: string; status: string; finished_at: string; location: string; database_bytes: number | null; asset_count: number | null; asset_bytes: number | null; notes: string };
const isStale = (finishedAt: string | undefined) => !finishedAt || Date.now() - new Date(finishedAt).getTime() > 7 * 86400_000;
const mb = (n: number | null) => (n === null ? "—" : `${(n / 1024 ** 2).toFixed(1)} MB`);

export default async function SettingsPage() {
  const supabase = await createClient();
  const [{ data: providers }, { data: backups }, storage] = await Promise.all([
    supabase.from("providers").select("*").order("name"),
    supabase.from("backup_runs").select("*").order("finished_at", { ascending: false }).limit(10),
    storageStatus(),
  ]);
  const last = (backups ?? [])[0] as Backup | undefined;
  const stale = isStale(last?.finished_at);

  return (
    <div className="max-w-4xl space-y-8">
      <h1 className="text-2xl font-semibold">Settings</h1>

      <section>
        <h2 className="text-sm font-semibold">Storage</h2>
        <div className="mt-2 rounded-2xl border border-zinc-200 bg-white p-5 text-sm">
          <p><span className="font-medium">{storage.freeGb.toFixed(1)} GB free</span> on the disk holding <code>{storage.root}</code></p>
          <p className="mt-1 text-zinc-500">Warning below {storage.warnGb} GB, critical below {storage.criticalGb} GB (set in <code>.env</code>). Status: {storage.level}.</p>
        </div>
      </section>

      <section>
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">Providers</h2>
          <Link href="/settings/prices" className="text-sm underline">Prices for cost estimates →</Link>
        </div>
        <p className="mt-1 text-xs text-zinc-500">Only the built-in dummy provider exists in Phase 1. Real AI providers are added in Phase 4 after their pricing and licence terms are reviewed.</p>
        <div className="mt-2 space-y-3">
          {(providers ?? []).map((p) => <ProviderForm key={p.id} provider={p} action={updateProvider.bind(null, p.id)} />)}
        </div>
      </section>

      <section>
        <h2 className="text-sm font-semibold">Backups</h2>
        {stale && (
          <p role="alert" className="mt-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-800">
            {last ? "The last backup is more than 7 days old." : "No backup has been recorded yet."} Run <code>pnpm backup</code> (see docs/backup-and-restore.md).
          </p>
        )}
        <ul className="mt-2 space-y-1 text-sm">
          {((backups ?? []) as Backup[]).map((b) => (
            <li key={b.id} className="rounded-lg border border-zinc-200 bg-white px-4 py-2">
              <span className={b.status === "succeeded" ? "text-green-700" : "text-red-700"}>{b.status}</span> · {new Date(b.finished_at).toLocaleString()} ·
              database {mb(b.database_bytes)} · {b.asset_count ?? 0} files ({mb(b.asset_bytes)}) · <code className="text-xs">{b.location}</code>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
