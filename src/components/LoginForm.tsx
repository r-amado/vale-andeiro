"use client";

import { FormEvent, useEffect, useState } from "react";

export function LoginForm() {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"email" | "code">("email");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [mailConfigured, setMailConfigured] = useState(true);
  const [statusReady, setStatusReady] = useState(false);

  useEffect(() => {
    fetch("/api/auth/status")
      .then((response) => response.json())
      .then((data: { mailConfigured?: boolean }) => {
        setMailConfigured(Boolean(data.mailConfigured));
      })
      .catch(() => setMailConfigured(false))
      .finally(() => setStatusReady(true));
  }, []);

  async function requestCode(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/auth/request-otp", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = (await response.json()) as { error?: string; message?: string };
      if (!response.ok) {
        setError(data.error || "Não foi possível pedir o código.");
        return;
      }
      setMessage(data.message || "Se o endereço estiver autorizado, receberá um código.");
      setStep("code");
    } catch {
      setError("Não foi possível contactar o servidor.");
    } finally {
      setBusy(false);
    }
  }

  async function verify(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/auth/verify-otp", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, code }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        setError(data.error || "Código inválido ou expirado.");
        return;
      }
      window.location.href = "/";
    } catch {
      setError("Não foi possível validar o código.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="login-wrap">
      <section className="login-card">
        <p className="eyebrow">Acesso reservado</p>
        <h1>Loteamento Vale do Andeiro · Azeitão — Modelo 3D</h1>
        <p className="lede">
          O acesso é exclusivo a endereços de correio eletrónico autorizados. Peça um código de 6 dígitos para entrar.
        </p>

        {statusReady && !mailConfigured ? (
          <p className="error">
            O envio de códigos por correio eletrónico não está configurado. O acesso permanece fechado.
          </p>
        ) : null}

        {step === "email" ? (
          <form onSubmit={requestCode}>
            <div className="field">
              <label htmlFor="email">Endereço de correio eletrónico autorizado</label>
              <input
                id="email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
                disabled={!mailConfigured}
              />
            </div>
            <div className="row">
              <button className="btn" type="submit" disabled={busy || !mailConfigured}>
                {busy ? "A enviar…" : "Pedir código de acesso"}
              </button>
              <button
                className="btn secondary"
                type="button"
                disabled={!mailConfigured}
                onClick={() => {
                  setError("");
                  setMessage("");
                  setStep("code");
                }}
              >
                Já tenho um código
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={verify}>
            <div className="field">
              <label htmlFor="code-email">Endereço autorizado</label>
              <input
                id="code-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
              />
            </div>
            <div className="field">
              <label htmlFor="code">Código de 6 dígitos</label>
              <input
                id="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="\d{6}"
                maxLength={6}
                value={code}
                onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                required
              />
            </div>
            <div className="row">
              <button className="btn" type="submit" disabled={busy}>
                {busy ? "A validar…" : "Entrar"}
              </button>
              <button className="btn secondary" type="button" onClick={() => setStep("email")}>
                Usar outro endereço
              </button>
            </div>
          </form>
        )}

        {message ? <p className="note">{message}</p> : null}
        {error ? <p className="error">{error}</p> : null}
        <p className="small" style={{ marginTop: 16 }}>
          O código é de utilização única e expira em 10 minutos.
        </p>
      </section>
    </main>
  );
}
