import Link from "next/link";
import { CAPABILITIES, type Capability, type Price } from "@/lib/prices";
import { createClient } from "@/lib/supabase/server";
import { addPrice, makeDefault, setPriceArchived, updatePrice } from "./actions";
import { PriceForm } from "./price-form";

export default async function PricesPage() {
  const supabase = await createClient();
  const { data } = await supabase.from("provider_prices").select("*").order("capability").order("provider_label");
  const prices = (data ?? []) as Price[];
  const active = prices.filter((p) => !p.archived_at);
  const archived = prices.filter((p) => p.archived_at);

  return (
    <div className="max-w-5xl space-y-8">
      <div>
        <Link href="/settings" className="text-sm text-zinc-500 hover:text-zinc-900">← Settings</Link>
        <h1 className="mt-2 text-2xl font-semibold">Prices</h1>
        <p className="text-sm text-zinc-500">
          Used only for cost estimates. Nothing here connects a service or spends money. An empty price means unknown and blocks
          production readiness; it is never treated as free. Real prices are checked provider by provider in Phase 4.
        </p>
      </div>

      {(Object.keys(CAPABILITIES) as Capability[]).map((cap) => {
        const rows = active.filter((p) => p.capability === cap);
        return (
          <section key={cap}>
            <h2 className="text-sm font-semibold">{CAPABILITIES[cap].label} <span className="font-normal text-zinc-500">· {CAPABILITIES[cap].unit}</span></h2>
            <div className="mt-2 space-y-3">
              {rows.map((p) => (
                <div key={p.id} className={`rounded-2xl border bg-white p-4 ${p.is_default ? "border-zinc-900" : "border-zinc-200"}`}>
                  <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-medium">{p.provider_label}</span>
                    <span>{p.unit_cost_usd === null ? <span className="text-amber-700">price unknown</span> : `$${Number(p.unit_cost_usd)}`}</span>
                    {p.is_default ? <span className="rounded bg-zinc-900 px-1.5 py-0.5 text-[10px] uppercase text-white">used for estimates</span>
                      : <form action={makeDefault.bind(null, p.id, cap)}><button className="text-xs underline">Use for estimates</button></form>}
                    <form action={setPriceArchived.bind(null, p.id, true)} className="ml-auto"><button className="text-xs text-zinc-500 underline">Archive</button></form>
                  </div>
                  <PriceForm action={updatePrice.bind(null, p.id)} price={p} />
                </div>
              ))}
              {rows.length === 0 && <p className="text-sm text-zinc-500">No price yet, so estimates show this as unknown.</p>}
            </div>
          </section>
        );
      })}

      <section className="rounded-2xl border border-dashed border-zinc-300 bg-white p-4">
        <h2 className="mb-3 text-sm font-semibold">Add a price</h2>
        <PriceForm action={addPrice} />
      </section>

      {archived.length > 0 && (
        <section>
          <h2 className="text-sm font-semibold text-zinc-500">Archived</h2>
          <ul className="mt-2 space-y-1 text-sm">
            {archived.map((p) => (
              <li key={p.id} className="flex items-center justify-between rounded-lg border border-zinc-200 bg-white px-4 py-2">
                <span>{p.provider_label} · {CAPABILITIES[p.capability].label}</span>
                <form action={setPriceArchived.bind(null, p.id, false)}><button className="text-xs underline">Restore</button></form>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
