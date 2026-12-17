import { z } from "zod";
import { audit, one, pool } from "@/lib/db";
import { distanceMeters, geofenceWarnMeters } from "@/lib/geo";
import { fail, ok, withUser } from "@/lib/http";
import { Position } from "@/lib/position";
import { pushWorkSession } from "@/lib/sync";

const Break = z
  .object({
    from: z.string().datetime({ offset: true }).optional(),
    to: z.string().datetime({ offset: true }).optional(),
    minutes: z.number().int().positive().max(600).optional(),
  })
  .refine((b) => (b.from && b.to) || b.minutes, "Pause braucht Zeitraum (von/bis) oder Dauer.");

const Body = z.object({
  position: Position.nullable(),
  report: z.string().trim().max(10000).optional(),
  breaks: z.array(Break).max(10).default([]),
});

/** Ausstempeln: GPS-Punkt, optionale Pausen, Bericht (Pflicht je nach Mitarbeiter-Einstellung). */
export function POST(req: Request) {
  return withUser(async (user) => {
    const body = Body.parse(await req.json());
    const s = await one<{ id: string; started_at: Date; lat: number | null; lng: number | null }>(
      `SELECT w.id, w.started_at, p.lat, p.lng FROM work_sessions w JOIN projects p ON p.id = w.project_id
        WHERE w.employee_id = $1 AND w.ended_at IS NULL`,
      [user.id]
    );
    if (!s) return fail(409, "Du bist nicht eingestempelt.");
    if (user.reportRequired && !body.report) {
      return fail(422, "Für dich ist vor dem Ausstempeln ein Bautagesbericht Pflicht.", { code: "report_required" });
    }

    const now = new Date();
    const breaks = body.breaks.map((b) => {
      if (b.from && b.to) {
        const from = new Date(b.from);
        const to = new Date(b.to);
        return { from, to, minutes: Math.round((to.getTime() - from.getTime()) / 60000) };
      }
      return { from: null, to: null, minutes: b.minutes! };
    });
    const workedMinutes = (now.getTime() - new Date(s.started_at).getTime()) / 60000;
    const breakMinutes = breaks.reduce((sum, b) => sum + b.minutes, 0);
    if (breaks.some((b) => b.minutes <= 0)) return fail(400, "Eine Pause endet vor ihrem Beginn.");
    if (breakMinutes >= workedMinutes) return fail(400, "Die Pausen sind länger als der Einsatz.");

    const pos = body.position;
    const distance = pos && s.lat != null && s.lng != null ? distanceMeters(pos.lat, pos.lng, s.lat, s.lng) : null;
    const flagged = !pos || (distance != null && distance > geofenceWarnMeters());

    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      for (const b of breaks) {
        await client.query("INSERT INTO breaks (work_session_id, started_at, ended_at, duration_minutes) VALUES ($1, $2, $3, $4)", [
          s.id,
          b.from,
          b.to,
          b.minutes,
        ]);
      }
      if (body.report) {
        await client.query("INSERT INTO reports (work_session_id, text) VALUES ($1, $2)", [s.id, body.report]);
      }
      await client.query(
        `UPDATE work_sessions SET ended_at = $2, end_lat = $3, end_lng = $4, end_accuracy_m = $5, end_distance_m = $6,
                end_flagged = $7, break_minutes = $8 WHERE id = $1`,
        [s.id, now, pos?.lat ?? null, pos?.lng ?? null, pos?.accuracy ?? null, distance, flagged, breakMinutes]
      );
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
    await audit(user.id, "clock_out", "work_session", s.id, { distance, flagged, breakMinutes, report: !!body.report });
    // Übertragung nach Odoo läuft im Hintergrund; Fehler landen im sync_log, der Mitarbeiter wird nicht aufgehalten.
    void pushWorkSession(s.id);

    const longNoBreak = workedMinutes > 360 && breakMinutes < 30;
    return ok({
      id: s.id,
      endedAt: now,
      netMinutes: Math.round(workedMinutes - breakMinutes),
      hint: longNoBreak ? "Hinweis: Bei mehr als 6 Stunden Arbeit sind laut Arbeitszeitgesetz 30 Minuten Pause vorgesehen." : null,
    });
  });
}
