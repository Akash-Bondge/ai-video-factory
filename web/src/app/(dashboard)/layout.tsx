import { redirect } from "next/navigation";
import { Nav } from "@/components/nav";
import { getUser } from "@/lib/supabase/server";
import { logout } from "../login/actions";

export default async function DashboardLayout({ children }: LayoutProps<"/">) {
  // The proxy already redirects, but every protected render checks again.
  const user = await getUser();
  if (!user) redirect("/login");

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
      <main className="flex-1 p-8">{children}</main>
    </div>
  );
}
