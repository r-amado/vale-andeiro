import { serveModelo } from "@/lib/modelo";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  return serveModelo(request, true);
}

export async function HEAD(request: Request) {
  return serveModelo(request, false);
}
