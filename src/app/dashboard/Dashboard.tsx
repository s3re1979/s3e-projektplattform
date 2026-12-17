"use client";
import { useCallback, useEffect, useState } from "react";
import type { CurrentUser } from "@/lib/auth";

type User = {
  id: string;
  odoo_employee_id: number | null;
  name: string;
  email: string | null;
  phone: string | null;
  role: string;
  trade: string | null;
  report_required: boolean;
  locked: boolean;
  has_password: boolean;
  last_login_at: string | null;
  open_session: { project: string; startedAt: string } | null;
};
type Session = {
  id: string;
  employee: string;
  project: string;
  started_at: string;
  ended_at: string | null;
  break_minutes: number;
  start_lat: number | null;
  start_lng: number | null;
  start_distance_m: number | null;
  start_flagged: boolean;
  end_flagged: boolean;
  has_report: boolean;
  odoo_timesheet_id: number | null;
};

const ROLES = ["monteur", "bauleitung", "management", "admin"];
const TRADES = ["", "elektriker", "partiefuehrer", "lehrling", "helfer"];
const TRADE_LABEL: Record<string, string> = { "": "–", elektriker: "Elektriker", partiefuehrer: "Partieführer", lehrling: "Lehrling", helfer: "Helfer" };

function fmt(ts: string | null) {
  return ts ? new Date(ts).toLocaleString("de-AT", { dateStyle: "short", timeStyle: "short" }) : "–";
}

export default function Dashboard({ me }: { me: CurrentUser }) {
  const [users, setUsers] = useState<User[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [msg, setMsg] = useState<{ kind: "error" | "success" | "notice"; text: string } | null>(null);
  const [edit, setEdit] = useState<User | null>(null);
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    const [u, s] = await Promise.all([
      fetch("/api/v1/admin/users").then((r) => r.json()),
      fetch("/api/v1/admin/sessions?days=7").then((r) => r.json()),
    ]);
    setUsers(u);
    setSessions(s);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function patch(id: string, body: Record<string, unknown>, successText: string) {
    const res = await fetch(`/api/v1/admin/users/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok) return setMsg({ kind: "error", text: data.error });
    setMsg({
      kind: "success",
      text: data.temporaryPassword ? `${successText} Einmal-Passwort: ${data.temporaryPassword} (wird nur jetzt angezeigt)` : successText,
    });
    await load();
  }

  async function sync() {
    setMsg({ kind: "notice", text: "Hole Daten aus Odoo …" });
    const res = await fetch("/api/v1/admin/sync", { method: "POST" });
    const data = await res.json();
    if (!res.ok) return setMsg({ kind: "error", text: data.error });
    setMsg({ kind: "success", text: `Aus Odoo geholt: ${data.projects} Projekte, ${data.employees} Mitarbeiter (${data.newEmployees} neu).` });
    await load();
  }

  async function logout() {
    await fetch("/api/v1/auth/logout", { method: "POST" });
    window.location.href = "/login";
  }

  return (
    <main className="wide">
      <header className="top">
        <h1>Management-Dashboard</h1>
        <div className="row">
          <span className="muted">{me.name}</span>
          <a href="/app"><button className="secondary">Stempel-App</button></a>
          <button className="secondary" onClick={sync}>Aus Odoo holen</button>
          <button className="secondary" onClick={logout}>Abmelden</button>
        </div>
      </header>
      {msg && <p className={msg.kind}>{msg.text}</p>}

      <h2>Benutzer</h2>
      <div className="row" style={{ marginBottom: 8 }}>
        <button onClick={() => { setCreating(true); setEdit(null); }}>Benutzer anlegen</button>
      </div>
      {(creating || edit) && (
        <UserForm
          user={edit}
          onCancel={() => { setCreating(false); setEdit(null); }}
          onSaved={async (text) => { setCreating(false); setEdit(null); setMsg({ kind: "success", text }); await load(); }}
          onError={(text) => setMsg({ kind: "error", text })}
        />
      )}
      <table>
        <thead>
          <tr>
            <th>Name</th><th>Kontakt</th><th>Rolle</th><th>Funktion</th><th>Berichtspflicht</th><th>Status</th><th>Letzte Anmeldung</th><th>Aktionen</th>
          </tr>
        </thead>
        <tbody>
          {users.map((u) => (
            <tr key={u.id}>
              <td>
                {u.name}
                {u.odoo_employee_id ? <div className="muted">Odoo #{u.odoo_employee_id}</div> : <div className="muted">nicht mit Odoo verknüpft</div>}
              </td>
              <td>{u.email ?? "–"}<div className="muted">{u.phone ?? ""}</div></td>
              <td>{u.role}</td>
              <td>{TRADE_LABEL[u.trade ?? ""]}</td>
              <td>
                <label style={{ margin: 0, display: "flex", gap: 6, alignItems: "center", color: "inherit" }}>
                  <input type="checkbox" style={{ width: "auto" }} checked={u.report_required}
                    onChange={(e) => patch(u.id, { reportRequired: e.target.checked }, `Berichtspflicht für ${u.name} ${e.target.checked ? "eingeschaltet" : "ausgeschaltet"}.`)} />
                  Ausstempeln nur mit Bericht
                </label>
              </td>
              <td>
                {u.locked ? <span className="badge bad">gesperrt</span> : !u.has_password ? <span className="badge warn">kein Zugang</span> : <span className="badge">aktiv</span>}
                {u.open_session && <div className="muted">eingestempelt: {u.open_session.project}</div>}
              </td>
              <td>{fmt(u.last_login_at)}</td>
              <td>
                <div className="row">
                  <button className="secondary" onClick={() => { setEdit(u); setCreating(false); }}>Bearbeiten</button>
                  <button className="secondary" onClick={() => patch(u.id, { resetPassword: true }, `Passwort von ${u.name} zurückgesetzt.`)}>
                    {u.has_password ? "Passwort zurücksetzen" : "Zugang erstellen"}
                  </button>
                  <button className="secondary" onClick={() => patch(u.id, { logoutDevices: true }, `${u.name} auf allen Geräten abgemeldet.`)}>Geräte abmelden</button>
                  {u.id !== me.id && (
                    <button className={u.locked ? "secondary" : "danger"} onClick={() => patch(u.id, { locked: !u.locked }, `${u.name} ${u.locked ? "entsperrt" : "gesperrt"}.`)}>
                      {u.locked ? "Entsperren" : "Sperren"}
                    </button>
                  )}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2>Einsätze der letzten 7 Tage</h2>
      <p className="muted">Die Kartenansicht der Stempelpunkte folgt im nächsten Schritt; die GPS-Punkte werden bereits gespeichert.</p>
      <table>
        <thead>
          <tr><th>Mitarbeiter</th><th>Projekt</th><th>Ein</th><th>Aus</th><th>Pause</th><th>GPS</th><th>Bericht</th><th>Odoo</th></tr>
        </thead>
        <tbody>
          {sessions.map((s) => (
            <tr key={s.id}>
              <td>{s.employee}</td>
              <td>{s.project}</td>
              <td>{fmt(s.started_at)}</td>
              <td>{s.ended_at ? fmt(s.ended_at) : <span className="badge">läuft</span>}</td>
              <td>{s.break_minutes ? `${s.break_minutes} min` : "–"}</td>
              <td>
                {s.start_lat != null ? (
                  <a href={`https://www.openstreetmap.org/?mlat=${s.start_lat}&mlon=${s.start_lng}#map=17/${s.start_lat}/${s.start_lng}`} target="_blank" rel="noreferrer">Karte</a>
                ) : "–"}
                {(s.start_flagged || s.end_flagged) && <div><span className="badge warn">{s.start_distance_m != null ? `${Math.round(s.start_distance_m)} m entfernt` : "ohne Standort"}</span></div>}
              </td>
              <td>{s.has_report ? "ja" : "–"}</td>
              <td>{s.odoo_timesheet_id ? `#${s.odoo_timesheet_id}` : "–"}</td>
            </tr>
          ))}
          {!sessions.length && <tr><td colSpan={8} className="muted">Noch keine Einsätze.</td></tr>}
        </tbody>
      </table>
    </main>
  );
}

function UserForm({ user, onCancel, onSaved, onError }: {
  user: User | null;
  onCancel: () => void;
  onSaved: (text: string) => void;
  onError: (text: string) => void;
}) {
  const [name, setName] = useState(user?.name ?? "");
  const [email, setEmail] = useState(user?.email ?? "");
  const [phone, setPhone] = useState(user?.phone ?? "");
  const [role, setRole] = useState(user?.role ?? "monteur");
  const [trade, setTrade] = useState(user?.trade ?? "");

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const body = { name, email: email || null, phone: phone || null, role, trade: trade || null };
    const res = await fetch(user ? `/api/v1/admin/users/${user.id}` : "/api/v1/admin/users", {
      method: user ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok) return onError(data.error);
    onSaved(user ? `${name} gespeichert.` : `${name} angelegt. Einmal-Passwort: ${data.temporaryPassword} (wird nur jetzt angezeigt)`);
  }

  return (
    <form className="card" onSubmit={save}>
      <h2 style={{ marginTop: 0 }}>{user ? `${user.name} bearbeiten` : "Neuer Benutzer"}</h2>
      <label>Name</label>
      <input value={name} onChange={(e) => setName(e.target.value)} required />
      <label>E-Mail (Anmeldename)</label>
      <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      <label>Handynummer</label>
      <input value={phone} onChange={(e) => setPhone(e.target.value)} />
      <label>Rolle</label>
      <select value={role} onChange={(e) => setRole(e.target.value)}>
        {ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
      </select>
      <label>Funktion</label>
      <select value={trade} onChange={(e) => setTrade(e.target.value)}>
        {TRADES.map((t) => <option key={t} value={t}>{TRADE_LABEL[t]}</option>)}
      </select>
      {!user && <p className="muted">Berichtspflicht wird nach Funktion vorbelegt (Lehrling und Helfer: aus) und ist danach in der Liste umschaltbar.</p>}
      <div className="row" style={{ marginTop: 12 }}>
        <button>Speichern</button>
        <button type="button" className="secondary" onClick={onCancel}>Abbrechen</button>
      </div>
    </form>
  );
}
