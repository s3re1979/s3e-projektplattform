import { pool, query } from "./db";
import { geocodePendingProjects } from "./geocode";
import { create, odooCompanyId, odooDatetime, odooPushEnabled, searchRead, OdooError } from "./odoo";

type M2O = [number, string] | false;

async function log(direction: "from_odoo" | "to_odoo", entity: string, entityId: string | null, status: string, message?: string) {
  await pool.query(
    "INSERT INTO sync_log (direction, entity, entity_id, status, message) VALUES ($1, $2, $3, $4, $5)",
    [direction, entity, entityId, status, message ?? null]
  );
}

/**
 * Baustellenadresse aus dem Projektnamen nach der S3-Konvention "Adresse - Beschreibung",
 * z. B. "Heiligenstädter Lände 19, 1190 Wien - Heizhaus". Ohne Postleitzahl im Namen: null.
 */
export function siteAddressFromName(name: string): string | null {
  const head = name.split(" - ")[0].trim();
  return /\d.*,\s*\d{4}\s+\p{L}/u.test(head) ? head : null;
}

/** Holt Projekte (mit Kundenadresse) und Mitarbeiter des Mandanten aus Odoo in die Projektdatenbank. */
export async function syncFromOdoo() {
  const companyId = odooCompanyId();
  const projects = await searchRead<{ id: number; name: string; partner_id: M2O; company_id: M2O; active: boolean }>(
    "project.project",
    [["company_id", "=", companyId]],
    ["name", "partner_id", "company_id", "active"]
  );
  const partnerIds = [...new Set(projects.map((p) => (p.partner_id ? p.partner_id[0] : null)).filter(Boolean))];
  const partners = partnerIds.length
    ? await searchRead<{
        id: number;
        name: string;
        email: string | false;
        street: string | false;
        zip: string | false;
        city: string | false;
      }>("res.partner", [["id", "in", partnerIds]], ["name", "email", "street", "zip", "city"])
    : [];
  const byId = new Map(partners.map((p) => [p.id, p]));

  for (const p of projects) {
    const partner = p.partner_id ? byId.get(p.partner_id[0]) : undefined;
    const customerAddress = partner ? [partner.street, [partner.zip, partner.city].filter(Boolean).join(" ")].filter(Boolean).join(", ") : null;
    const siteAddress = siteAddressFromName(p.name) ?? customerAddress;
    await pool.query(
      `INSERT INTO projects (odoo_project_id, name, customer_name, customer_email, customer_address, site_address, odoo_company_id, active, synced_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, now())
       ON CONFLICT (odoo_project_id) DO UPDATE SET
         name = EXCLUDED.name, customer_name = EXCLUDED.customer_name, customer_email = EXCLUDED.customer_email,
         customer_address = EXCLUDED.customer_address,
         site_address = CASE WHEN projects.site_address_manual THEN projects.site_address ELSE EXCLUDED.site_address END,
         odoo_company_id = EXCLUDED.odoo_company_id, active = EXCLUDED.active, synced_at = now()`,
      [p.id, p.name, partner?.name ?? null, partner?.email || null, customerAddress || null, siteAddress || null, companyId, p.active]
    );
  }
  // Projekte, die in Odoo nicht mehr zum Mandanten gehören, ausblenden
  await pool.query("UPDATE projects SET active = false WHERE NOT (odoo_project_id = ANY($1::int[]))", [projects.map((p) => p.id)]);

  const employees = await searchRead<{ id: number; name: string; work_email: string | false; mobile_phone: string | false }>(
    "hr.employee",
    [["company_id", "=", companyId]],
    ["name", "work_email", "mobile_phone"]
  );
  let newEmployees = 0;
  for (const e of employees) {
    const res = await pool.query(
      `INSERT INTO employees (odoo_employee_id, name, phone)
       VALUES ($1, $2, $3)
       ON CONFLICT (odoo_employee_id) DO UPDATE SET name = EXCLUDED.name, updated_at = now()
       RETURNING (xmax = 0) AS inserted`,
      [e.id, e.name, e.mobile_phone || null]
    );
    if (res.rows[0]?.inserted) newEmployees++;
  }
  await log("from_odoo", "projects+employees", null, "ok", `${projects.length} Projekte, ${employees.length} Mitarbeiter`);
  const geo = await geocodePendingProjects();
  return { projects: projects.length, employees: employees.length, newEmployees, ...geo };
}

/** Überträgt einen abgeschlossenen Einsatz als Anwesenheit und Stundenzettel nach Odoo. */
export async function pushWorkSession(workSessionId: string) {
  if (!odooPushEnabled()) {
    await log("to_odoo", "work_session", workSessionId, "skipped", "ODOO_PUSH_ENABLED ist aus");
    return;
  }
  const [s] = await query<{
    started_at: Date;
    ended_at: Date;
    break_minutes: number;
    start_lat: number | null;
    start_lng: number | null;
    end_lat: number | null;
    end_lng: number | null;
    odoo_employee_id: number | null;
    odoo_project_id: number;
    employee_name: string;
    report: string | null;
  }>(
    `SELECT w.started_at, w.ended_at, w.break_minutes, w.start_lat, w.start_lng, w.end_lat, w.end_lng,
            e.odoo_employee_id, e.name AS employee_name, p.odoo_project_id, r.text AS report
       FROM work_sessions w JOIN employees e ON e.id = w.employee_id JOIN projects p ON p.id = w.project_id
       LEFT JOIN reports r ON r.work_session_id = w.id
      WHERE w.id = $1 AND w.ended_at IS NOT NULL`,
    [workSessionId]
  );
  if (!s) return;
  if (!s.odoo_employee_id) {
    await log("to_odoo", "work_session", workSessionId, "error", `${s.employee_name} ist mit keinem Odoo-Mitarbeiter verknüpft`);
    return;
  }
  try {
    const attendance: Record<string, unknown> = {
      employee_id: s.odoo_employee_id,
      check_in: odooDatetime(s.started_at),
      check_out: odooDatetime(s.ended_at),
    };
    if (s.start_lat != null) Object.assign(attendance, { in_latitude: s.start_lat, in_longitude: s.start_lng });
    if (s.end_lat != null) Object.assign(attendance, { out_latitude: s.end_lat, out_longitude: s.end_lng });
    const attendanceId = await create("hr.attendance", attendance);

    const hours = Math.max(0, (s.ended_at.getTime() - s.started_at.getTime()) / 3_600_000 - s.break_minutes / 60);
    const timesheetId = await create("account.analytic.line", {
      project_id: s.odoo_project_id,
      employee_id: s.odoo_employee_id,
      date: s.started_at.toISOString().slice(0, 10),
      unit_amount: Math.round(hours * 100) / 100,
      name: (s.report ?? "Einsatz laut Stempel-App").slice(0, 500),
    });
    await pool.query("UPDATE work_sessions SET odoo_attendance_id = $2, odoo_timesheet_id = $3 WHERE id = $1", [
      workSessionId,
      attendanceId,
      timesheetId,
    ]);
    await log("to_odoo", "work_session", workSessionId, "ok", `Anwesenheit ${attendanceId}, Stundenzettel ${timesheetId}`);
  } catch (err) {
    await log("to_odoo", "work_session", workSessionId, "error", err instanceof OdooError ? err.message : String(err));
  }
}
