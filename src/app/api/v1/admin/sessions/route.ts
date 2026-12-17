import { query } from "@/lib/db";
import { ok, withUser } from "@/lib/http";

/** Einsätze der letzten Tage mit GPS-Punkten, für Liste und spätere Kartenansicht. */
export function GET(req: Request) {
  return withUser(
    async () => {
      const days = Math.min(Math.max(Number(new URL(req.url).searchParams.get("days")) || 7, 1), 90);
      const rows = await query(
        `SELECT w.id, e.name AS employee, p.name AS project, w.started_at, w.ended_at, w.break_minutes,
                w.start_lat, w.start_lng, w.start_distance_m, w.start_flagged,
                w.end_lat, w.end_lng, w.end_distance_m, w.end_flagged,
                (r.id IS NOT NULL) AS has_report, w.odoo_timesheet_id
           FROM work_sessions w JOIN employees e ON e.id = w.employee_id JOIN projects p ON p.id = w.project_id
           LEFT JOIN reports r ON r.work_session_id = w.id
          WHERE w.started_at > now() - make_interval(days => $1)
          ORDER BY w.started_at DESC`,
        [days]
      );
      return ok(rows);
    },
    { manager: true }
  );
}
