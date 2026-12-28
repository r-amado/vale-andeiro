import { mailConfigured } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  return Response.json(
    { mailConfigured: mailConfigured() },
    { headers: { "cache-control": "private, no-store" } },
  );
}
