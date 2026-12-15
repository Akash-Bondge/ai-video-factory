import { redirect } from "next/navigation";
import { Nav } from "@/components/nav";
import { storageStatus } from "@/lib/storage";
import { getUser } from "@/lib/supabase/server";
import { logout } from "../login/actions";

export default async function DashboardLayout({ children }: LayoutProps<"/">) {
  // The proxy already redirects, but every protected render checks again.
  const user = await getUser();
  if (!user) redirect("/login");
  const storage = await storageStatus();

  return (
    <div className="flex min-h-screen">
      <aside className="flex w-64 shrink-0 flex-col border-r border-zinc-200 bg-white p-4">
        <div className="mb-6 px-3">
          <p className="text-sm font-semibold">AI Video Factory</p>
          <p className="truncate text-xs text-zinc-500">{user.email}</p>
        </div>
        <Nav />
        <form action={logout} className="mt-auto px-3 pt-6">
          <button type="submit" className="text-sm text-zinc-500 hover:text-zinc-900">
            Log out
          </button>
        </form>
      </aside>
      <main className="flex-1 p-8">
        {storage.level !== "ok" && (
          <div
            role="alert"
            className={`mb-6 rounded-xl border px-4 py-3 text-sm ${
              storage.level === "critical" ? "border-red-300 bg-red-50 text-red-800" : "border-amber-300 bg-amber-50 text-amber-800"
            }`}
          >
            {storage.level === "critical" ? "Storage critically low" : "Storage running low"}: {storage.freeGb.toFixed(1)} GB free
            on the disk holding {storage.root} (warning below {storage.warnGb} GB, critical below {storage.criticalGb} GB).
            Archive or delete unused files, or move assets to an external drive.
          </div>
        )}
        {children}
      </main>
    </div>
  );
}
