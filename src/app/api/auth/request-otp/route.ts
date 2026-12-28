import {
  assertSameOriginMutation,
  audit,
  clientIp,
  createOtp,
  ensureAuthReady,
  findAllowlist,
  isEmail,
  mailConfigured,
  normalizeEmail,
  rateLimit,
} from "@/lib/auth";
import { sendOtpEmail } from "@/lib/mail";

export const dynamic = "force-dynamic";

const GENERIC =
  "Se o endereço estiver autorizado, o código de 6 dígitos foi enviado. Verifique o correio eletrónico.";

const UNAVAILABLE =
  "O envio de códigos por correio eletrónico não está configurado. O acesso permanece fechado.";

export async function POST(request: Request) {
  const blocked = assertSameOriginMutation(request);
  if (blocked) return blocked;

  try {
    await ensureAuthReady();
  } catch {
    return Response.json({ error: UNAVAILABLE }, { status: 503, headers: { "cache-control": "private, no-store" } });
  }

  const ip = clientIp(request);
  if (!(await rateLimit(`otp-ip:${ip}`, 20, 15 * 60_000))) {
    return Response.json(
      { error: "Demasiados pedidos. Tente novamente dentro de alguns minutos." },
      { status: 429, headers: { "cache-control": "private, no-store" } },
    );
  }

  let body: { email?: string };
  try {
    body = (await request.json()) as { email?: string };
  } catch {
    return Response.json({ error: "Pedido inválido." }, { status: 400 });
  }
  const email = normalizeEmail(body.email ?? "");
  if (!isEmail(email)) {
    return Response.json({ error: "Indique um endereço de correio eletrónico válido." }, { status: 400 });
  }
  if (!(await rateLimit(`otp-email:${email}`, 5, 15 * 60_000))) {
    return Response.json(
      { error: "Demasiados pedidos para este endereço. Tente novamente dentro de alguns minutos." },
      { status: 429, headers: { "cache-control": "private, no-store" } },
    );
  }

  if (!mailConfigured()) {
    await audit(email, "otp_sem_envio", request, "envio de correio não configurado");
    return Response.json(
      { error: UNAVAILABLE, mailConfigured: false },
      { status: 503, headers: { "cache-control": "private, no-store" } },
    );
  }

  const allowed = await findAllowlist(email);
  if (!allowed) {
    await audit(email, "otp_pedido_nao_autorizado", request);
    return Response.json(
      { ok: true, message: GENERIC, mailConfigured: true },
      { headers: { "cache-control": "private, no-store" } },
    );
  }

  const code = await createOtp(email);
  try {
    await sendOtpEmail(email, code);
    await audit(email, "otp_enviado", request);
  } catch {
    await audit(email, "otp_envio_falhou", request);
    return Response.json(
      { error: "Não foi possível enviar o código. Tente novamente ou contacte um administrador." },
      { status: 502, headers: { "cache-control": "private, no-store" } },
    );
  }

  return Response.json(
    { ok: true, mailConfigured: true, message: GENERIC },
    { headers: { "cache-control": "private, no-store" } },
  );
}
