"use client";

import { useState } from "react";
import { AllowlistModal } from "./AllowlistModal";

export function ModeloShell({ email, admin }: { email: string; admin: boolean }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  async function logout() {
    setBusy(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } finally {
      window.location.href = "/";
    }
  }

  return (
    <div className="modelo-shell">
      <iframe
        className="modelo-frame"
        src="/modelo"
        title="Modelo 3D do Loteamento Vale do Andeiro"
        allow="fullscreen"
      />
      <div className="chrome" aria-label="Sessão">
        <span className="small">{email}</span>
        {admin ? (
          <button type="button" onClick={() => setOpen(true)}>
            Acessos
          </button>
        ) : null}
        <button type="button" onClick={logout} disabled={busy}>
          {busy ? "A sair…" : "Sair"}
        </button>
      </div>
      {open ? <AllowlistModal onClose={() => setOpen(false)} /> : null}
    </div>
  );
}
