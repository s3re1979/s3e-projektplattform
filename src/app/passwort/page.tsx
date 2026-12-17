"use client";
import { useState } from "react";

export default function PasswordPage() {
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (pw.length < 8) return setError("Mindestens 8 Zeichen.");
    if (pw !== pw2) return setError("Die Passwörter stimmen nicht überein.");
    const res = await fetch("/api/v1/me", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ newPassword: pw }),
    });
    if (!res.ok) return setError((await res.json()).error ?? "Fehler beim Speichern.");
    window.location.href = "/";
  }

  return (
    <main>
      <h1>Eigenes Passwort festlegen</h1>
      <form className="card" onSubmit={submit}>
        <p className="muted">Bitte ersetze das Einmal-Passwort durch ein eigenes.</p>
        <label htmlFor="pw">Neues Passwort</label>
        <input id="pw" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} />
        <label htmlFor="pw2">Wiederholen</label>
        <input id="pw2" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} />
        {error && <p className="error">{error}</p>}
        <p />
        <button className="big">Speichern</button>
      </form>
    </main>
  );
}
