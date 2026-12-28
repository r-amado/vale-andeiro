import { readFile } from "node:fs/promises";
import path from "node:path";
import { getSessionUser } from "./auth";

const MODEL_PATH = path.join(process.cwd(), "private", "modelo", "index.html");

const PRIVATE_HEADERS = {
  "cache-control": "private, no-store",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "x-robots-tag": "noindex, nofollow",
  "x-frame-options": "SAMEORIGIN",
};

const MODEL_CSP = [
  "default-src 'none'",
  "script-src 'unsafe-inline' https://cdn.jsdelivr.net",
  "style-src 'unsafe-inline' https://fonts.googleapis.com",
  "font-src https://fonts.gstatic.com",
  "img-src data: blob:",
  "connect-src 'none'",
  "media-src 'none'",
  "worker-src 'none'",
  "frame-ancestors 'self'",
  "base-uri 'none'",
  "form-action 'none'",
].join("; ");

function loginPage(): Response {
  return new Response(null, {
    status: 302,
    headers: { ...PRIVATE_HEADERS, location: "/" },
  });
}

export async function serveModelo(request: Request, includeBody: boolean): Promise<Response> {
  const user = await getSessionUser(request);
  if (!user) return loginPage();

  let bytes: Buffer;
  try {
    bytes = await readFile(MODEL_PATH);
  } catch {
    return Response.json(
      { error: "Ficheiro indisponível." },
      { status: 503, headers: PRIVATE_HEADERS },
    );
  }

  const headers = new Headers({
    ...PRIVATE_HEADERS,
    "content-type": "text/html; charset=utf-8",
    "content-length": String(bytes.byteLength),
    "content-security-policy": MODEL_CSP,
  });
  if (!includeBody) return new Response(null, { status: 200, headers });
  return new Response(new Uint8Array(bytes), { status: 200, headers });
}
