"use client";
import { useCallback, useEffect, useState } from "react";

type Pos = { lat: number; lng: number; accuracy?: number } | null;
type Project = { id: string; name: string; customer_name: string | null; address: string | null; distanceM: number | null };
type OpenSession = { id: string; started_at: string; project_name: string; address: string | null; start_flagged: boolean } | null;
type BreakInput = { mode: "range" | "minutes"; from: string; to: string; minutes: string };

function getPosition(): Promise<Pos> {
  return new Promise((resolve) => {
    if (!("geolocation" in navigator)) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 }
    );
  });
}

function km(m: number | null) {
  if (m == null) return "";
  return m < 1000 ? `${m} m` : `${(m / 1000).toFixed(1)} km`;
}

/** "HH:MM" von heute als ISO-Zeitpunkt mit Zeitzone. */
function todayAt(hhmm: string) {
  const [h, m] = hhmm.split(":").map(Number);
  const d = new Date();
  d.setHours(h, m, 0, 0);
  return d.toISOString();
}

export default function StampApp({ name }: { name: string }) {
  const [session, setSession] = useState<OpenSession>(null);
  const [reportRequired, setReportRequired] = useState(true);
  const [projects, setProjects] = useState<Project[]>([]);
  const [filter, setFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "error" | "notice" | "success"; text: string } | null>(null);
  const [report, setReport] = useState("");
  const [breaks, setBreaks] = useState<BreakInput[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    const cur = await fetch("/api/v1/sessions/current").then((r) => r.json());
    setSession(cur.session);
    setReportRequired(cur.reportRequired);
    if (!cur.session) {
      const pos = await getPosition();
      const q = pos ? `?lat=${pos.lat}&lng=${pos.lng}` : "";
      setProjects(await fetch(`/api/v1/projects${q}`).then((r) => r.json()));
      if (!pos) setMsg({ kind: "notice", text: "Standort nicht verfügbar. Projekte sind alphabetisch sortiert." });
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function clockIn(p: Project) {
    setBusy(true);
    setMsg(null);
    const position = await getPosition();
    const res = await fetch("/api/v1/sessions/start", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ projectId: p.id, position }),
    });
    const data = await res.json();
    setBusy(false);
    if (!res.ok) return setMsg({ kind: "error", text: data.error });
    setMsg(
      data.flagged
        ? { kind: "notice", text: position ? `Eingestempelt, aber ${km(data.distanceM)} von der Baustelle entfernt.` : "Eingestempelt ohne Standort." }
        : { kind: "success", text: `Eingestempelt auf ${p.name}.` }
    );
    await load();
  }

  async function clockOut() {
    if (reportRequired && !report.trim()) {
      return setMsg({ kind: "error", text: "Bitte zuerst den Bautagesbericht ausfüllen." });
    }
    const payloadBreaks = [];
    for (const b of breaks) {
      if (b.mode === "range") {
        if (!b.from || !b.to) return setMsg({ kind: "error", text: "Bei jeder Pause von und bis angeben." });
        payloadBreaks.push({ from: todayAt(b.from), to: todayAt(b.to) });
      } else {
        const minutes = Number(b.minutes);
        if (!Number.isInteger(minutes) || minutes <= 0) return setMsg({ kind: "error", text: "Pausendauer in ganzen Minuten angeben." });
        payloadBreaks.push({ minutes });
      }
    }
    setBusy(true);
    setMsg(null);
    const position = await getPosition();
    const res = await fetch("/api/v1/sessions/stop", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ position, report: report.trim() || undefined, breaks: payloadBreaks }),
    });
    const data = await res.json();
    setBusy(false);
    if (!res.ok) return setMsg({ kind: "error", text: data.error });
    const h = Math.floor(data.netMinutes / 60);
    const m = data.netMinutes % 60;
    setMsg({ kind: data.hint ? "notice" : "success", text: `Ausgestempelt. Arbeitszeit ${h} h ${m} min.${data.hint ? " " + data.hint : ""}` });
    setReport("");
    setBreaks([]);
    await load();
  }

  async function logout() {
    await fetch("/api/v1/auth/logout", { method: "POST" });
    window.location.href = "/login";
  }

  const shown = projects.filter((p) =>
    `${p.name} ${p.customer_name ?? ""} ${p.address ?? ""}`.toLowerCase().includes(filter.toLowerCase())
  );

  return (
    <main>
      <header className="top">
        <h1>Hallo {name.split(" ")[0]}</h1>
        <button className="secondary" onClick={logout}>Abmelden</button>
      </header>
      {msg && <p className={msg.kind}>{msg.text}</p>}
      {loading ? (
        <p className="muted">Lade …</p>
      ) : session ? (
        <>
          <div className="card">
            <div className="muted">Eingestempelt seit {new Date(session.started_at).toLocaleTimeString("de-AT", { hour: "2-digit", minute: "2-digit" })}</div>
            <h2 style={{ margin: "4px 0" }}>{session.project_name}</h2>
            {session.address && <div className="muted">{session.address}</div>}
            {session.start_flagged && <span className="badge warn">Stempelort weit von der Baustelle</span>}
          </div>

          <div className="card">
            <h2 style={{ marginTop: 0 }}>Bautagesbericht {reportRequired ? <span className="badge">Pflicht</span> : <span className="badge">freiwillig</span>}</h2>
            <label htmlFor="report">Was wurde heute gemacht?</label>
            <textarea id="report" value={report} onChange={(e) => setReport(e.target.value)} placeholder="Tätigkeiten, Besonderheiten, offene Punkte" />
            <p className="muted">Fotos, Sprachnachricht, Material und Kundenunterschrift folgen in der nächsten Ausbaustufe.</p>
          </div>

          <div className="card">
            <h2 style={{ marginTop: 0 }}>Pausen (optional)</h2>
            {breaks.map((b, i) => (
              <div key={i} className="row" style={{ marginBottom: 8 }}>
                <select value={b.mode} style={{ width: "auto" }} onChange={(e) => setBreaks(breaks.map((x, j) => (j === i ? { ...x, mode: e.target.value as BreakInput["mode"] } : x)))}>
                  <option value="range">von/bis</option>
                  <option value="minutes">Dauer</option>
                </select>
                {b.mode === "range" ? (
                  <>
                    <input type="time" style={{ width: "auto" }} value={b.from} onChange={(e) => setBreaks(breaks.map((x, j) => (j === i ? { ...x, from: e.target.value } : x)))} />
                    <input type="time" style={{ width: "auto" }} value={b.to} onChange={(e) => setBreaks(breaks.map((x, j) => (j === i ? { ...x, to: e.target.value } : x)))} />
                  </>
                ) : (
                  <input type="number" min={1} placeholder="Minuten" style={{ width: 110 }} value={b.minutes} onChange={(e) => setBreaks(breaks.map((x, j) => (j === i ? { ...x, minutes: e.target.value } : x)))} />
                )}
                <button className="secondary" onClick={() => setBreaks(breaks.filter((_, j) => j !== i))}>Entfernen</button>
              </div>
            ))}
            <button className="secondary" onClick={() => setBreaks([...breaks, { mode: "minutes", from: "", to: "", minutes: "30" }])}>Pause hinzufügen</button>
          </div>

          <button className="big danger" disabled={busy} onClick={clockOut}>Ausstempeln</button>
        </>
      ) : (
        <>
          <p className="muted">Projekt wählen und einstempeln. Die nächstgelegenen Baustellen stehen oben.</p>
          <input placeholder="Projekt suchen" value={filter} onChange={(e) => setFilter(e.target.value)} />
          <p />
          <div className="list">
            {shown.map((p) => (
              <button key={p.id} className="project" disabled={busy} onClick={() => clockIn(p)}>
                <strong>{p.name}</strong>
                <div className="muted">
                  {[p.customer_name, p.address].filter(Boolean).join(" · ")}
                  {p.distanceM != null && ` · ${km(p.distanceM)}`}
                </div>
              </button>
            ))}
            {!shown.length && <p className="muted">Keine Projekte gefunden. Im Dashboard „Aus Odoo holen“ ausführen.</p>}
          </div>
        </>
      )}
    </main>
  );
}
