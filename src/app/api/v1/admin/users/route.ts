import bcrypt from "bcryptjs";
import { audit, one, query } from "@/lib/db";
import { fail, ok, withUser } from "@/lib/http";
import { temporaryPassword } from "@/lib/password";
import { CreateUser, defaultReportRequired } from "@/lib/users";

const SELECT = `SELECT e.id, e.odoo_employee_id, e.name, e.email, e.phone, e.role, e.trade, e.report_required, e.locked,
        e.must_change_password, e.password_hash IS NOT NULL AS has_password, e.last_login_at,
        (SELECT json_build_object('project', p.name, 'startedAt', w.started_at)
           FROM work_sessions w JOIN projects p ON p.id = w.project_id
          WHERE w.employee_id = e.id AND w.ended_at IS NULL) AS open_session
   FROM employees e`;

export function GET() {
  return withUser(async () => ok(await query(`${SELECT} ORDER BY e.locked, e.name`)), { manager: true });
}

/** Neuen App-Benutzer anlegen; liefert ein Einmal-Passwort für die Erstanmeldung. */
export function POST(req: Request) {
  return withUser(
    async (admin) => {
      const b = CreateUser.parse(await req.json());
      if (b.role === "admin" && admin.role !== "admin") return fail(403, "Nur Administratoren dürfen Administratoren anlegen.");
      if (b.email && (await one("SELECT 1 FROM employees WHERE email = $1", [b.email]))) {
        return fail(409, "Diese E-Mail-Adresse ist schon vergeben.");
      }
      const password = temporaryPassword();
      const row = await one<{ id: string }>(
        `INSERT INTO employees (name, email, phone, role, trade, report_required, odoo_employee_id, password_hash, must_change_password)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, true) RETURNING id`,
        [
          b.name,
          b.email,
          b.phone ?? null,
          b.role,
          b.trade ?? null,
          b.reportRequired ?? defaultReportRequired(b.trade),
          b.odooEmployeeId ?? null,
          await bcrypt.hash(password, 12),
        ]
      );
      await audit(admin.id, "user_created", "employee", row!.id, { email: b.email, role: b.role });
      return ok({ id: row!.id, temporaryPassword: password }, 201);
    },
    { manager: true }
  );
}
