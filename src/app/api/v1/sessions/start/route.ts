import { z } from "zod";
import { audit, one } from "@/lib/db";
import { distanceMeters, geofenceWarnMeters } from "@/lib/geo";
import { fail, ok, withUser } from "@/lib/http";
import { Position } from "@/lib/position";

const Body = z.object({ projectId: z.string().uuid(), position: Position.nullable() });

/** Einstempeln auf ein Projekt, mit GPS-Punkt. */
export function POST(req: Request) {
  return withUser(async (user) => {
    const { projectId, position } = Body.parse(await req.json());
    const project = await one<{ id: string; lat: number | null; lng: number | null }>(
      "SELECT id, lat, lng FROM projects WHERE id = $1 AND active",
      [projectId]
    );
    if (!project) return fail(404, "Projekt nicht gefunden.");
    const open = await one("SELECT id FROM work_sessions WHERE employee_id = $1 AND ended_at IS NULL", [user.id]);
    if (open) return fail(409, "Du bist bereits eingestempelt. Bitte zuerst ausstempeln.");

    const distance =
      position && project.lat != null && project.lng != null
        ? distanceMeters(position.lat, position.lng, project.lat, project.lng)
        : null;
    const flagged = !position || (distance != null && distance > geofenceWarnMeters());
    const s = await one<{ id: string; started_at: string }>(
      `INSERT INTO work_sessions (employee_id, project_id, start_lat, start_lng, start_accuracy_m, start_distance_m, start_flagged)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id, started_at`,
      [user.id, projectId, position?.lat ?? null, position?.lng ?? null, position?.accuracy ?? null, distance, flagged]
    );
    await audit(user.id, "clock_in", "work_session", s!.id, { projectId, distance, flagged });
    return ok({ ...s, distanceM: distance == null ? null : Math.round(distance), flagged }, 201);
  });
}
