import { z } from "zod";
import { audit, one, pool } from "@/lib/db";
import { geocodePendingProjects } from "@/lib/geocode";
import { fail, ok, withUser } from "@/lib/http";

const Body = z.union([
  z.object({ siteAddress: z.string().trim().min(5).max(300) }),
  z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }),
  z.object({ resetToAuto: z.literal(true) }),
]);

/**
 * Baustellenadresse von Hand setzen (wird danach automatisch geokodiert und beim Odoo-Abgleich nicht mehr überschrieben),
 * Koordinaten von Hand setzen, oder beides wieder auf automatisch stellen.
 */
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return withUser(
    async (admin) => {
      const b = Body.parse(await req.json());
      if (!(await one("SELECT 1 FROM projects WHERE id = $1", [id]))) return fail(404, "Projekt nicht gefunden.");
      if ("siteAddress" in b) {
        await pool.query(
          "UPDATE projects SET site_address = $2, site_address_manual = true, coords_manual = false, geocoded_address = NULL WHERE id = $1",
          [id, b.siteAddress]
        );
      } else if ("lat" in b) {
        await pool.query("UPDATE projects SET lat = $2, lng = $3, coords_manual = true, geocode_status = 'von Hand' WHERE id = $1", [id, b.lat, b.lng]);
      } else {
        // Beim nächsten Odoo-Abgleich wird die Adresse wieder aus dem Projektnamen bzw. vom Kunden übernommen.
        await pool.query("UPDATE projects SET site_address_manual = false, coords_manual = false, geocoded_address = NULL WHERE id = $1", [id]);
      }
      await audit(admin.id, "project_location_updated", "project", id, b);
      const geo = await geocodePendingProjects();
      return ok({ ok: true, ...geo });
    },
    { manager: true }
  );
}
