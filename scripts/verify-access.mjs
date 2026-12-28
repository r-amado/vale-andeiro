import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { readdir, readFile, stat, writeFile, mkdir } from "node:fs/promises";
import { statSync } from "node:fs";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const root = process.cwd();
const port = 43125;
const base = `http://127.0.0.1:${port}`;
const sinkPort = 2527;
const sinkFile = "/tmp/vale-andeiro-smtp.jsonl";

const expected = {
  file: "private/modelo/index.html",
  sha1: "4d561820a3d521666d1019e09d22d4aff28c88fe",
  bytes: 169138,
};

const markers = [
  "Vale do Andeiro — modelo 3D",
  "Modelo 3D do loteamento Vale do Andeiro",
  "v2.5 · 27-12-2026",
];

const leakPaths = [
  "/",
  "/modelo",
  "/index.html",
  "/private/modelo/index.html",
  "/modelo/index.html",
];

const results = [];

function record(name, ok, detail = "") {
  results.push({ name, ok, detail });
  const mark = ok ? "PASS" : "FAIL";
  console.log(`${mark}  ${name}${detail ? ` — ${detail}` : ""}`);
}

function sha1(buf) {
  return createHash("sha1").update(buf).digest("hex");
}

async function waitForPortFree(tries = 40) {
  for (let i = 0; i < tries; i += 1) {
    try {
      await fetch(`${base}/`, { redirect: "manual" });
    } catch {
      return;
    }
    await delay(250);
  }
  throw new Error(`port ${port} is still in use`);
}

async function waitFor(url, tries = 60) {
  for (let i = 0; i < tries; i += 1) {
    try {
      const response = await fetch(url, { redirect: "manual" });
      if (response.status > 0) return;
    } catch {
      // retry
    }
    await delay(500);
  }
  throw new Error(`server did not start: ${url}`);
}

function start(command, args, env) {
  const child = spawn(command, args, {
    cwd: root,
    env: { ...process.env, ...env },
    stdio: ["ignore", "pipe", "pipe"],
    detached: true,
  });
  child.stdout.on("data", (chunk) => process.stdout.write(chunk));
  child.stderr.on("data", (chunk) => process.stderr.write(chunk));
  return child;
}

async function stop(child) {
  if (child?.pid) {
    try {
      process.kill(-child.pid, "SIGTERM");
    } catch {
      try { child.kill("SIGTERM"); } catch { /* already stopped */ }
    }
  }
  await delay(400);
  const killers = spawn("bash", ["-lc", "pids=$(pgrep -f 'next-server|smtp-sink.mjs' || true); if [ -n \"$pids\" ]; then kill $pids || true; fi"], {
    stdio: "ignore",
  });
  await new Promise((resolve) => killers.on("exit", resolve));
  await delay(400);
}

function cookieFrom(response) {
  const raw = response.headers.getSetCookie?.() ?? [];
  return raw[0] ?? response.headers.get("set-cookie") ?? "";
}

async function bodyText(response) {
  return Buffer.from(await response.arrayBuffer());
}

function containsMarker(buf) {
  const text = buf.toString("utf8");
  return markers.some((marker) => text.includes(marker));
}

async function walk(dir, acc = []) {
  let entries = [];
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return acc;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) await walk(full, acc);
    else acc.push(full);
  }
  return acc;
}

async function scanTree(label, dir) {
  const files = await walk(dir);
  const hits = [];
  for (const file of files) {
    if (file.includes(`${path.sep}private${path.sep}modelo${path.sep}`)) continue;
    const info = await stat(file);
    if (info.size > 8_000_000) continue;
    const buf = await readFile(file);
    if (containsMarker(buf) || (buf.length === expected.bytes && sha1(buf) === expected.sha1)) {
      hits.push(path.relative(root, file));
    }
  }
  record(`no model copies in ${label}`, hits.length === 0, hits.slice(0, 8).join(", "));
}

async function assertDenied(pathname, cookie) {
  const headers = cookie ? { cookie } : {};
  const response = await fetch(`${base}${pathname}`, { headers, redirect: "manual" });
  const buf = await bodyText(response);
  const leaked = containsMarker(buf) || (buf.length === expected.bytes && sha1(buf) === expected.sha1);
  const cache = response.headers.get("cache-control") ?? "";
  const loginOk = pathname === "/" && response.status === 200 && buf.toString("utf8").includes("Pedir código");
  const okStatus = loginOk || response.status === 401 || response.status === 302 || response.status === 404 || response.status === 307;
  record(
    `deny ${pathname}${cookie ? " with bad session" : ""}`,
    !leaked && okStatus,
    `status ${response.status}; cache ${cache || "none"}; bytes ${buf.length}`,
  );
}

function decodeSmtp(raw) {
  const unfolded = raw.replace(/=\r?\n/g, "");
  const bytes = [];
  for (let i = 0; i < unfolded.length; i += 1) {
    if (unfolded[i] === "=" && /^[0-9A-Fa-f]{2}$/.test(unfolded.slice(i + 1, i + 3))) {
      bytes.push(parseInt(unfolded.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      bytes.push(unfolded.charCodeAt(i));
    }
  }
  return Buffer.from(bytes).toString("utf8");
}

async function login(email) {
  await writeFile(sinkFile, "");
  const requested = await fetch(`${base}/api/auth/request-otp`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: base, "sec-fetch-site": "same-origin" },
    body: JSON.stringify({ email }),
  });
  const requestBody = await requested.json();
  if (!requested.ok) throw new Error(`request-otp failed: ${requested.status} ${JSON.stringify(requestBody)}`);
  if (JSON.stringify(requestBody).includes("Código:")) {
    throw new Error("OTP leaked in API response");
  }
  await delay(300);
  const lines = (await readFile(sinkFile, "utf8")).trim().split("\n").filter(Boolean);
  const last = JSON.parse(lines.at(-1));
  const decoded = decodeSmtp(last.raw);
  const match = /Código: (\d{6})/.exec(decoded);
  if (!match) throw new Error("OTP email did not contain a code");
  if (!decoded.includes("utilização única") || !decoded.includes("10 minutos")) {
    throw new Error("OTP email is not in European Portuguese");
  }
  const verified = await fetch(`${base}/api/auth/verify-otp`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: base, "sec-fetch-site": "same-origin" },
    body: JSON.stringify({ email, code: match[1] }),
  });
  const setCookie = cookieFrom(verified);
  const verifiedBody = await verified.json();
  return { requested, requestBody, verified, verifiedBody, setCookie, code: match[1] };
}

async function main() {
  await mkdir("/tmp", { recursive: true });

  const buf = await readFile(path.join(root, expected.file));
  record(`disk ${expected.file}`, buf.length === expected.bytes && sha1(buf) === expected.sha1, `${buf.length} ${sha1(buf)}`);

  const rootCopy = (() => {
    try {
      return statSync(path.join(root, "index.html")).isFile();
    } catch {
      return false;
    }
  })();
  record("model file is not at the repository root", !rootCopy);

  await scanTree("public", path.join(root, "public"));
  await scanTree("src", path.join(root, "src"));

  await waitForPortFree();
  let closed = start(path.join(root, "node_modules", ".bin", "next"), ["start", "--port", String(port)], {
    NODE_ENV: "production",
    RESEND_API_KEY: "",
    OTP_FROM_EMAIL: "",
    SMTP_HOST: "",
    SMTP_USER: "",
    SMTP_PASS: "",
    DATABASE_URL: "",
  });
  try {
    await waitFor(`${base}/`);
    const status = await fetch(`${base}/api/auth/status`);
    const statusBody = await status.json();
    record(
      "status reports mailConfigured false",
      status.ok && statusBody.mailConfigured === false && Object.keys(statusBody).join(",") === "mailConfigured",
      JSON.stringify(statusBody),
    );

    const closedRequest = await fetch(`${base}/api/auth/request-otp`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: base, "sec-fetch-site": "same-origin" },
      body: JSON.stringify({ email: "ricardo@amado.com.pt" }),
    });
    const closedBody = await closedRequest.json();
    record(
      "fail closed when mail is not configured",
      closedRequest.status === 503 && String(closedBody.error || "").includes("não está configurado"),
      `status ${closedRequest.status}`,
    );

    for (const pathname of leakPaths) await assertDenied(pathname);
    await assertDenied("/modelo", "va_session=" + "ab".repeat(32));
    await assertDenied("/index.html", "va_session=" + "cd".repeat(32));

    const home = await fetch(`${base}/`);
    const homeText = await home.text();
    record(
      "login page is Portuguese and has no model",
      home.ok && homeText.includes("Pedir código") && homeText.includes("Loteamento Vale do Andeiro") && !containsMarker(Buffer.from(homeText)),
    );
  } finally {
    await stop(closed);
    await waitForPortFree();
  }

  await writeFile(sinkFile, "");
  const sink = start("node", ["scripts/smtp-sink.mjs"], { SMTP_SINK_PORT: String(sinkPort), SMTP_SINK_FILE: sinkFile });
  const open = start(path.join(root, "node_modules", ".bin", "next"), ["start", "--port", String(port)], {
    NODE_ENV: "production",
    RESEND_API_KEY: "",
    SMTP_HOST: "127.0.0.1",
    SMTP_PORT: String(sinkPort),
    SMTP_USER: "vale",
    SMTP_PASS: "teste",
    OTP_FROM_EMAIL: "Vale do Andeiro <acesso@example.test>",
    DATABASE_URL: "",
  });

  try {
    await waitFor(`${base}/`);
    await delay(400);
    const openStatus = await fetch(`${base}/api/auth/status`).then((response) => response.json());
    if (!openStatus.mailConfigured) throw new Error("mail-configured server did not start");
    record("status reports mailConfigured true", openStatus.mailConfigured === true);

    const unknown = await fetch(`${base}/api/auth/request-otp`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: base, "sec-fetch-site": "same-origin" },
      body: JSON.stringify({ email: "desconhecido@example.com" }),
    });
    const unknownBody = await unknown.json();
    const knownProbe = await fetch(`${base}/api/auth/request-otp`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: base, "sec-fetch-site": "same-origin" },
      body: JSON.stringify({ email: "ricardo.amado@tyurama.com" }),
    });
    const knownBody = await knownProbe.json();
    record(
      "unknown email gets the same generic response",
      unknown.ok && knownProbe.ok && unknownBody.message === knownBody.message && !JSON.stringify(unknownBody).match(/\d{6}/),
      unknownBody.message,
    );

    const session = await login("ricardo@amado.com.pt");
    const cookieHeader = session.setCookie;
    record(
      "session cookie is HttpOnly, Secure, SameSite=Lax",
      /HttpOnly/i.test(cookieHeader) && /Secure/i.test(cookieHeader) && /SameSite=Lax/i.test(cookieHeader) && /va_session=/.test(cookieHeader) && /Max-Age=604800/.test(cookieHeader),
      cookieHeader.replace(/va_session=[^;]+/, "va_session=<redacted>"),
    );
    const token = /va_session=([a-f0-9]{64})/.exec(cookieHeader)?.[1];
    record("login succeeded", session.verified.ok && Boolean(token), `status ${session.verified.status}`);

    const reuse = await fetch(`${base}/api/auth/verify-otp`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: base, "sec-fetch-site": "same-origin" },
      body: JSON.stringify({ email: "ricardo@amado.com.pt", code: session.code }),
    });
    record("OTP is single-use", reuse.status === 401, `status ${reuse.status}`);

    const homeAuth = await fetch(`${base}/`, { headers: { cookie: `va_session=${token}` } });
    const homeAuthText = await homeAuth.text();
    record(
      "authenticated home serves the shell, not a public model file",
      homeAuth.ok && homeAuthText.includes("/modelo") && homeAuthText.includes("Sair") && !containsMarker(Buffer.from(homeAuthText)),
    );

    for (const pathname of ["/modelo", "/index.html"]) {
      const response = await fetch(`${base}${pathname}`, { headers: { cookie: `va_session=${token}` }, redirect: "manual" });
      const modelBuf = await bodyText(response);
      const cache = response.headers.get("cache-control") ?? "";
      record(
        `authenticated ${pathname} is byte-identical`,
        response.status === 200 && modelBuf.length === expected.bytes && sha1(modelBuf) === expected.sha1 && cache.includes("private") && cache.includes("no-store"),
        `status ${response.status}; ${modelBuf.length} ${sha1(modelBuf)}; ${cache}`,
      );
    }

    const adminList = await fetch(`${base}/api/admin/allowlist`, { headers: { cookie: `va_session=${token}` } });
    const adminBody = await adminList.json();
    const emails = (adminBody.entries ?? []).map((entry) => entry.email).sort();
    record(
      "initial allowlist has two admins and Yury",
      adminList.ok && emails.join(",") === "ricardo.amado@tyurama.com,ricardo@amado.com.pt,yury@tyurama.com",
      emails.join(","),
    );

    const added = await fetch(`${base}/api/admin/allowlist`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: base,
        "sec-fetch-site": "same-origin",
        cookie: `va_session=${token}`,
      },
      body: JSON.stringify({ email: "visita@example.com", name: "Visita", role: "viewer" }),
    });
    record("admin can add an allowed email", added.ok, `status ${added.status}`);

    const promoted = await fetch(`${base}/api/admin/allowlist`, {
      method: "PATCH",
      headers: {
        "content-type": "application/json",
        origin: base,
        "sec-fetch-site": "same-origin",
        cookie: `va_session=${token}`,
      },
      body: JSON.stringify({ email: "visita@example.com", role: "admin" }),
    });
    record("admin can toggle admin role", promoted.ok, `status ${promoted.status}`);

    const viewerLogin = await login("yury@tyurama.com");
    const viewerToken = /va_session=([a-f0-9]{64})/.exec(viewerLogin.setCookie)?.[1];
    const viewerAdmin = await fetch(`${base}/api/admin/allowlist`, { headers: { cookie: `va_session=${viewerToken}` } });
    record("viewer cannot manage the allowlist", viewerAdmin.status === 403, `status ${viewerAdmin.status}`);
    const viewerModel = await fetch(`${base}/modelo`, { headers: { cookie: `va_session=${viewerToken}` } });
    const viewerBuf = await bodyText(viewerModel);
    record("authorized user can read the model", viewerModel.status === 200 && sha1(viewerBuf) === expected.sha1);

    const removed = await fetch(`${base}/api/admin/allowlist?email=${encodeURIComponent("visita@example.com")}`, {
      method: "DELETE",
      headers: { origin: base, "sec-fetch-site": "same-origin", cookie: `va_session=${token}` },
    });
    record("admin can remove an allowed email", removed.ok, `status ${removed.status}`);

    await fetch(`${base}/api/auth/request-otp`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: base, "sec-fetch-site": "same-origin" },
      body: JSON.stringify({ email: "yury@tyurama.com" }),
    });
    await delay(200);
    const attemptLines = (await readFile(sinkFile, "utf8")).trim().split("\n").filter(Boolean);
    const attemptMail = decodeSmtp(JSON.parse(attemptLines.at(-1)).raw);
    const attemptCode = /Código: (\d{6})/.exec(attemptMail)?.[1];
    let locked = false;
    for (let i = 0; i < 5; i += 1) {
      const wrong = await fetch(`${base}/api/auth/verify-otp`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: base, "sec-fetch-site": "same-origin" },
        body: JSON.stringify({ email: "yury@tyurama.com", code: "000000" }),
      });
      if (wrong.status === 401) locked = true;
    }
    const afterLock = await fetch(`${base}/api/auth/verify-otp`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: base, "sec-fetch-site": "same-origin" },
      body: JSON.stringify({ email: "yury@tyurama.com", code: attemptCode }),
    });
    record("OTP is attempt-limited", locked && afterLock.status === 401, `status ${afterLock.status}`);

    let limited = false;
    for (let i = 0; i < 6; i += 1) {
      const response = await fetch(`${base}/api/auth/request-otp`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: base, "sec-fetch-site": "same-origin" },
        body: JSON.stringify({ email: "limite@example.com" }),
      });
      if (response.status === 429) limited = true;
    }
    record("OTP requests are rate-limited", limited);

    const logout = await fetch(`${base}/api/auth/logout`, {
      method: "POST",
      headers: { origin: base, "sec-fetch-site": "same-origin", cookie: `va_session=${token}` },
    });
    record("logout succeeds", logout.ok, `status ${logout.status}`);
    const after = await fetch(`${base}/modelo`, { headers: { cookie: `va_session=${token}` }, redirect: "manual" });
    const afterBuf = await bodyText(after);
    record("logged-out session cannot read the model", after.status !== 200 && !containsMarker(afterBuf), `status ${after.status}`);
  } finally {
    await stop(open);
    await stop(sink);
  }

  const failed = results.filter((item) => !item.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  if (failed.length) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
