import { one } from "@/lib/db";
import { ok, withUser } from "@/lib/http";

/** Offener Einsatz des angemeldeten Mitarbeiters, falls vorhanden. */
export function GET() {
  return withUser(async (user) => {
    const s = await one(
      `SELECT w.id, w.started_at, w.start_flagged, w.start_distance_m, p.id AS project_id, p.name AS project_name, p.site_address AS address
         FROM work_sessions w JOIN projects p ON p.id = w.project_id
        WHERE w.employee_id = $1 AND w.ended_at IS NULL`,
      [user.id]
    );
    return ok({ session: s, reportRequired: user.reportRequired });
  });
}
