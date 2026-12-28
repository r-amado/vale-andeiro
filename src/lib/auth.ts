import { createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { sql } from "./db";
import { mailConfigured } from "./mail";

export const SESSION_COOKIE = "va_session";
const SESSION_DAYS = 7;
const OTP_MINUTES = 10;
const OTP_MAX_ATTEMPTS = 5;

export type Role = "viewer" | "admin";

export type SessionUser = {
  email: string;
  name: string | null;
  organization: string | null;
  role: Role;
};

export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

export function isEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) && value.length <= 200;
}

export { mailConfigured };

export function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]?.trim().slice(0, 80) || "unknown";
  return request.headers.get("x-real-ip")?.slice(0, 80) || "unknown";
}

export function assertSameOriginMutation(request: Request): Response | null {
  const site = request.headers.get("sec-fetch-site");
  if (site === "same-origin" || site === "none") return null;
  if (site) {
    return Response.json({ error: "Pedido recusado." }, { status: 403 });
  }
  const origin = request.headers.get("origin");
  if (!origin || origin === "null") {
    return Response.json({ error: "Pedido recusado." }, { status: 403 });
  }
  return null;
}

async function secret(name: string): Promise<string> {
  const rows = await sql<{ value: string }>("select value from app_secrets where name = $1", [name]);
  if (rows[0]?.value) return rows[0].value;
  const value = randomBytes(32).toString("hex");
  await sql(
    "insert into app_secrets (name, value) values ($1, $2) on conflict (name) do nothing",
    [name, value],
  );
  const again = await sql<{ value: string }>("select value from app_secrets where name = $1", [name]);
  if (!again[0]?.value) {
    throw new Error("auth_secret_unavailable");
  }
  return again[0].value;
}

export async function ensureAuthReady(): Promise<void> {
  await secret("otp_pepper");
  await secret("session_pepper");
}

async function pepper(name: "otp_pepper" | "session_pepper"): Promise<string> {
  return secret(name);
}

export async function hashOtp(email: string, code: string): Promise<string> {
  return createHmac("sha256", await pepper("otp_pepper")).update(`${email}:${code}`).digest("hex");
}

export async function hashToken(token: string): Promise<string> {
  return createHmac("sha256", await pepper("session_pepper")).update(token).digest("hex");
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

export async function rateLimit(key: string, limit: number, windowMs: number): Promise<boolean> {
  const now = new Date();
  const rows = await sql<{ window_start: string | Date; count: number }>(
    "select window_start, count from rate_limits where key = $1",
    [key],
  );
  const row = rows[0];
  if (!row || now.getTime() - new Date(row.window_start).getTime() > windowMs) {
    await sql(
      `insert into rate_limits (key, window_start, count) values ($1, $2, 1)
       on conflict (key) do update set window_start = excluded.window_start, count = 1`,
      [key, now.toISOString()],
    );
    return true;
  }
  if (row.count >= limit) return false;
  await sql("update rate_limits set count = count + 1 where key = $1", [key]);
  return true;
}

export async function findAllowlist(email: string): Promise<SessionUser | null> {
  const rows = await sql<{ email: string; name: string | null; organization: string | null; role: Role }>(
    "select email, name, organization, role from allowlist where email = $1",
    [email],
  );
  return rows[0] ?? null;
}

export async function createOtp(email: string): Promise<string> {
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const id = randomBytes(16).toString("hex");
  const expires = new Date(Date.now() + OTP_MINUTES * 60_000).toISOString();
  await sql("update otp_codes set used_at = now() where email = $1 and used_at is null", [email]);
  await sql(
    "insert into otp_codes (id, email, code_hash, expires_at) values ($1, $2, $3, $4)",
    [id, email, await hashOtp(email, code), expires],
  );
  return code;
}

export async function consumeOtp(email: string, code: string): Promise<boolean> {
  if (!/^\d{6}$/.test(code)) return false;
  const rows = await sql<{ id: string; code_hash: string; expires_at: string | Date; attempts: number }>(
    `select id, code_hash, expires_at, attempts from otp_codes
     where email = $1 and used_at is null
     order by created_at desc limit 1`,
    [email],
  );
  const row = rows[0];
  if (!row) return false;
  if (new Date(row.expires_at).getTime() < Date.now()) return false;
  if (row.attempts >= OTP_MAX_ATTEMPTS) {
    await sql("update otp_codes set used_at = now() where id = $1 and used_at is null", [row.id]);
    return false;
  }
  const expected = await hashOtp(email, code);
  if (!safeEqual(row.code_hash, expected)) {
    const nextAttempts = row.attempts + 1;
    if (nextAttempts >= OTP_MAX_ATTEMPTS) {
      await sql(
        "update otp_codes set attempts = $2, used_at = now() where id = $1 and used_at is null",
        [row.id, nextAttempts],
      );
    } else {
      await sql("update otp_codes set attempts = $2 where id = $1 and used_at is null", [row.id, nextAttempts]);
    }
    return false;
  }
  const updated = await sql<{ id: string }>(
    "update otp_codes set used_at = now() where id = $1 and used_at is null returning id",
    [row.id],
  );
  return updated.length === 1;
}

export async function createSession(email: string): Promise<string> {
  const token = randomBytes(32).toString("hex");
  const id = randomBytes(16).toString("hex");
  const expires = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60_000).toISOString();
  await sql(
    "insert into sessions (id, token_hash, email, expires_at) values ($1, $2, $3, $4)",
    [id, await hashToken(token), email, expires],
  );
  return token;
}

function cookieSecure(): string {
  return process.env.NODE_ENV === "production" ? "; Secure" : "";
}

export function sessionCookie(token: string): string {
  const maxAge = SESSION_DAYS * 24 * 60 * 60;
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax${cookieSecure()}; Max-Age=${maxAge}`;
}

export function clearSessionCookie(): string {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax${cookieSecure()}; Max-Age=0`;
}

function readCookie(request: Request, name: string): string | null {
  const header = request.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return rest.join("=");
  }
  return null;
}

export async function getSessionUser(request: Request): Promise<SessionUser | null> {
  try {
    await ensureAuthReady();
    const token = readCookie(request, SESSION_COOKIE);
    if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
    const rows = await sql<{ email: string; expires_at: string | Date }>(
      "select email, expires_at from sessions where token_hash = $1",
      [await hashToken(token)],
    );
    const session = rows[0];
    if (!session || new Date(session.expires_at).getTime() < Date.now()) return null;
    return findAllowlist(session.email);
  } catch {
    return null;
  }
}

export async function requireUser(request: Request): Promise<SessionUser | Response> {
  const user = await getSessionUser(request);
  if (!user) {
    return Response.json(
      { error: "Autenticação necessária." },
      { status: 401, headers: { "cache-control": "private, no-store" } },
    );
  }
  return user;
}

export async function requireAdmin(request: Request): Promise<SessionUser | Response> {
  const user = await requireUser(request);
  if (user instanceof Response) return user;
  if (user.role !== "admin") {
    return Response.json({ error: "Acesso reservado a administradores." }, { status: 403 });
  }
  return user;
}

export async function destroySession(request: Request): Promise<void> {
  const token = readCookie(request, SESSION_COOKIE);
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return;
  try {
    await sql("delete from sessions where token_hash = $1", [await hashToken(token)]);
  } catch {
    // Fail closed: the cookie is cleared by the caller even if the store is unavailable.
  }
}

export async function audit(
  email: string | null,
  action: string,
  request: Request,
  detail?: string | null,
): Promise<void> {
  await sql(
    "insert into audit_log (id, email, action, detail, ip) values ($1,$2,$3,$4,$5)",
    [randomBytes(12).toString("hex"), email, action, detail ?? null, clientIp(request)],
  );
}

export async function countAdmins(): Promise<number> {
  const rows = await sql<{ count: string }>("select count(*)::text as count from allowlist where role = 'admin'");
  return Number(rows[0]?.count ?? 0);
}
