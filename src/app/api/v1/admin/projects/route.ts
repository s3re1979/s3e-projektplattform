import { query } from "@/lib/db";
import { ok, withUser } from "@/lib/http";

/** Projekte mit Kunden- und Baustellenadresse sowie Stand der Geokodierung. */
export function GET() {
  return withUser(
    async () =>
      ok(
        await query(
          `SELECT id, odoo_project_id, name, customer_name, customer_address, site_address, site_address_manual,
                  lat, lng, coords_manual, geocode_status
             FROM projects WHERE active ORDER BY name`
        )
      ),
    { manager: true }
  );
}
