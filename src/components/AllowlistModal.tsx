"use client";

import { FormEvent, useEffect, useState } from "react";

type Entry = {
  email: string;
  name: string | null;
  organization: string | null;
  role: "viewer" | "admin";
  created_at: string;
};

export function AllowlistModal({ onClose }: { onClose: () => void }) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);

  async function load() {
    const response = await fetch("/api/admin/allowlist");
    if (response.status === 401) {
      window.location.href = "/";
      return;
    }
    if (!response.ok) {
      setError("Não foi possível carregar os endereços autorizados.");
      return;
    }
    setEntries(((await response.json()) as { entries: Entry[] }).entries);
  }

  useEffect(() => {
    load()
      .catch(() => setError("Não foi possível carregar os endereços autorizados."))
      .finally(() => setLoading(false));
  }, []);

  async function addEntry(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    const formEl = event.currentTarget;
    const form = new FormData(formEl);
    const response = await fetch("/api/admin/allowlist", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: form.get("email"),
        name: form.get("name"),
        organization: form.get("organization"),
        role: form.get("role"),
      }),
    });
    const data = (await response.json()) as { error?: string };
    if (!response.ok) {
      setError(data.error || "Não foi possível guardar o acesso.");
      return;
    }
    formEl.reset();
    setNotice("Acesso guardado.");
    await load();
  }

  async function setRole(email: string, role: "viewer" | "admin") {
    setError("");
    setNotice("");
    const response = await fetch("/api/admin/allowlist", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, role }),
    });
    const data = (await response.json()) as { error?: string };
    if (!response.ok) {
      setError(data.error || "Não foi possível actualizar a função.");
      return;
    }
    setNotice("Função actualizada.");
    await load();
  }

  async function removeEntry(email: string) {
    setError("");
    setNotice("");
    const response = await fetch(`/api/admin/allowlist?email=${encodeURIComponent(email)}`, { method: "DELETE" });
    const data = (await response.json()) as { error?: string };
    if (!response.ok) {
      setError(data.error || "Não foi possível remover o acesso.");
      return;
    }
    await load();
  }

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <section
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="allowlist-title"
        onClick={(event) => event.stopPropagation()}
      >
        <p className="eyebrow">Administração</p>
        <h2 id="allowlist-title">Endereços autorizados</h2>
        <p className="lede">Acrescente, remova ou altere a função dos endereços que podem pedir um código de acesso.</p>
        {error ? <p className="error">{error}</p> : null}
        {notice ? <p className="ok">{notice}</p> : null}

        {loading ? <p className="small">A carregar os endereços autorizados…</p> : null}
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Endereço</th>
                <th>Função</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {entries.map((entry) => (
                <tr key={entry.email}>
                  <td>{entry.name ? `${entry.name} · ` : ""}{entry.email}</td>
                  <td>
                    <div className="role-toggle">
                      <button
                        className="btn secondary"
                        type="button"
                        disabled={entry.role === "viewer"}
                        onClick={() => setRole(entry.email, "viewer")}
                      >
                        Consulta
                      </button>
                      <button
                        className="btn secondary"
                        type="button"
                        disabled={entry.role === "admin"}
                        onClick={() => setRole(entry.email, "admin")}
                      >
                        Administração
                      </button>
                    </div>
                  </td>
                  <td>
                    <button className="btn danger" type="button" onClick={() => removeEntry(entry.email)}>
                      Remover
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <form onSubmit={addEntry} className="allow-form">
          <div className="field">
            <label htmlFor="allow-email">Correio eletrónico</label>
            <input id="allow-email" name="email" type="email" required />
          </div>
          <div className="field">
            <label htmlFor="allow-name">Nome</label>
            <input id="allow-name" name="name" />
          </div>
          <div className="field">
            <label htmlFor="allow-org">Entidade</label>
            <input id="allow-org" name="organization" />
          </div>
          <div className="field">
            <label htmlFor="allow-role">Função</label>
            <select id="allow-role" name="role" defaultValue="viewer">
              <option value="viewer">Consulta</option>
              <option value="admin">Administração</option>
            </select>
          </div>
          <div className="row">
            <button className="btn" type="submit">Guardar acesso</button>
            <button className="btn secondary" type="button" onClick={onClose}>Fechar</button>
          </div>
        </form>
      </section>
    </div>
  );
}
