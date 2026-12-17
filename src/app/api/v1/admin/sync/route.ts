import { audit } from "@/lib/db";
import { OdooError } from "@/lib/odoo";
import { fail, ok, withUser } from "@/lib/http";
import { syncFromOdoo } from "@/lib/sync";

/** Projekte und Mitarbeiter jetzt aus Odoo holen. */
export function POST() {
  return withUser(
    async (admin) => {
      try {
        const result = await syncFromOdoo();
        await audit(admin.id, "odoo_sync", "system", "odoo", result);
        return ok(result);
      } catch (err) {
        if (err instanceof OdooError) return fail(502, err.message);
        throw err;
      }
    },
    { manager: true }
  );
}
