import { query } from "@/lib/db";
import { distanceMeters } from "@/lib/geo";
import { ok, withUser } from "@/lib/http";

/** Aktive Projekte des Mandanten, sortiert nach Entfernung zum übergebenen Standort. */
export function GET(req: Request) {
  return withUser(async () => {
    const url = new URL(req.url);
    const lat = Number(url.searchParams.get("lat"));
    const lng = Number(url.searchParams.get("lng"));
    const hasPos = url.searchParams.has("lat") && Number.isFinite(lat) && Number.isFinite(lng);
    const rows = await query<{ id: string; name: string; customer_name: string | null; address: string | null; lat: number | null; lng: number | null }>(
      "SELECT id, name, customer_name, site_address AS address, lat, lng FROM projects WHERE active ORDER BY name"
    );
    const list = rows.map((p) => ({
      ...p,
      distanceM: hasPos && p.lat != null && p.lng != null ? Math.round(distanceMeters(lat, lng, p.lat, p.lng)) : null,
    }));
    if (hasPos) list.sort((a, b) => (a.distanceM ?? Infinity) - (b.distanceM ?? Infinity));
    return ok(list);
  });
}
