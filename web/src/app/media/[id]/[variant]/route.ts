import { NextResponse, type NextRequest } from "next/server";
import { backendUrl, getAccessToken } from "@/lib/backend";
import { getUser } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Streams a stored file from the backend, keeping the login token on the server. Supports Range for video seeking. */
export async function GET(request: NextRequest, ctx: RouteContext<"/media/[id]/[variant]">) {
  const { id, variant } = await ctx.params;
  if (!UUID.test(id) || (variant !== "file" && variant !== "thumbnail")) {
    return new NextResponse("Not found", { status: 404 });
  }
  if (!(await getUser())) return new NextResponse("Unauthorized", { status: 401 });
  const token = await getAccessToken();
  if (!token) return new NextResponse("Unauthorized", { status: 401 });

  const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
  const range = request.headers.get("range");
  if (range) headers.Range = range;

  let upstream: Response;
  try {
    upstream = await fetch(`${backendUrl()}/api/assets/${id}/${variant}`, { headers, cache: "no-store" });
  } catch {
    return new NextResponse("The backend is not running. Start it with: pnpm dev:api", { status: 503 });
  }

  const out = new Headers();
  for (const h of ["content-type", "content-length", "content-range", "accept-ranges", "content-disposition", "etag", "last-modified"]) {
    const v = upstream.headers.get(h);
    if (v) out.set(h, v);
  }
  out.set("Cache-Control", "private, max-age=300");
  out.set("X-Content-Type-Options", "nosniff");
  return new NextResponse(upstream.body, { status: upstream.status, headers: out });
}
