import { pool, query } from "./db";

/**
 * Geokodierung von Baustellenadressen über OpenStreetMap (Nominatim).
 * Nutzungsregeln: höchstens 1 Anfrage pro Sekunde, eindeutige Kennung im User-Agent, Ergebnisse speichern.
 * https://operations.osmfoundation.org/policies/nominatim/
 */
const ENDPOINT = process.env.GEOCODER_URL ?? "https://nominatim.openstreetmap.org/search";
const USER_AGENT = "S3E-Projektplattform/0.1 (Baustellen-Geokodierung)";

/** Entfernt Zusätze, die Nominatim nicht kennt: Tür, Top, Stiege, Stockwerk. */
export function cleanAddress(address: string) {
  return address
    .replace(/\b(T[üu]r|Top|Stiege|Stg\.?)\s*\d+\w*/gi, "")
    .replace(/\b\d+\.\s*(OG|Stock|DG|UG|EG)\b/gi, "")
    .replace(/(\d+[a-z]?)\/[\w./ ]*?(?=,|$)/gi, "$1")
    .replace(/\s*,\s*,/g, ",")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export async function geocode(address: string): Promise<{ lat: number; lng: number } | null> {
  const url = `${ENDPOINT}?${new URLSearchParams({ q: cleanAddress(address), format: "jsonv2", limit: "1", countrycodes: "at" })}`;
  const res = await fetch(url, { headers: { "User-Agent": USER_AGENT, "Accept-Language": "de" }, cache: "no-store" });
  if (!res.ok) throw new Error(`Geokodierung HTTP ${res.status}`);
  const data = (await res.json()) as { lat: string; lon: string }[];
  if (!data.length) return null;
  return { lat: Number(data[0].lat), lng: Number(data[0].lon) };
}

/** Geokodiert alle aktiven Projekte, deren Baustellenadresse neu ist oder sich geändert hat. */
export async function geocodePendingProjects() {
  const rows = await query<{ id: string; site_address: string }>(
    `SELECT id, site_address FROM projects
      WHERE active AND NOT coords_manual AND site_address IS NOT NULL
        AND geocoded_address IS DISTINCT FROM site_address`
  );
  let found = 0;
  let missing = 0;
  for (const [i, p] of rows.entries()) {
    if (i > 0) await new Promise((r) => setTimeout(r, 1100));
    try {
      const pos = await geocode(p.site_address);
      await pool.query(
        "UPDATE projects SET lat = $2, lng = $3, geocoded_address = $4, geocode_status = $5 WHERE id = $1",
        [p.id, pos?.lat ?? null, pos?.lng ?? null, p.site_address, pos ? "ok" : "nicht gefunden"]
      );
      if (pos) found++;
      else missing++;
    } catch (err) {
      await pool.query("UPDATE projects SET geocode_status = $2 WHERE id = $1", [p.id, String(err).slice(0, 200)]);
      missing++;
    }
  }
  return { geocoded: found, notFound: missing };
}
