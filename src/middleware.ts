import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const SESSION_COOKIE = "va_session";
const PUBLIC_EXACT = new Set(["/", "/entrar", "/favicon.svg", "/favicon.ico", "/og.jpg"]);

function isPublic(pathname: string): boolean {
  if (PUBLIC_EXACT.has(pathname)) return true;
  if (pathname.startsWith("/api/auth/")) return true;
  if (pathname.startsWith("/_next/")) return true;
  return false;
}

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (isPublic(pathname)) {
    const response = NextResponse.next();
    response.headers.set("cache-control", "private, no-store");
    return response;
  }

  const cookie = request.cookies.get(SESSION_COOKIE)?.value;
  const privateHeaders = { "cache-control": "private, no-store" };

  if (!cookie) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Autenticação necessária." }, { status: 401, headers: privateHeaders });
    }
    const url = request.nextUrl.clone();
    url.pathname = "/";
    url.search = "";
    const redirect = NextResponse.redirect(url);
    redirect.headers.set("cache-control", "private, no-store");
    return redirect;
  }

  const response = NextResponse.next();
  response.headers.set("cache-control", "private, no-store");
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image).*)"],
};
