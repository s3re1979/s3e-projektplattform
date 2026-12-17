import bcrypt from "bcryptjs";
import { audit, one, pool } from "@/lib/db";
import { fail, ok, withUser } from "@/lib/http";
import { temporaryPassword } from "@/lib/password";
import { UpdateUser } from "@/lib/users";

/** Benutzer bearbeiten: Stammdaten, Rolle, Berichtspflicht, sperren, Passwort zurücksetzen, Geräte abmelden. */
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return withUser(
    async (admin) => {
      const b = UpdateUser.parse(await req.json());
      const target = await one<{ role: string }>("SELECT role FROM employees WHERE id = $1", [id]);
      if (!target) return fail(404, "Benutzer nicht gefunden.");
      if ((target.role === "admin" || b.role === "admin") && admin.role !== "admin") {
        return fail(403, "Nur Administratoren dürfen Administratoren ändern.");
      }
      if (id === admin.id && (b.locked || (b.role && b.role !== admin.role))) {
        return fail(400, "Den eigenen Zugang kannst du nicht sperren oder herabstufen.");
      }
      if (b.email && (await one("SELECT 1 FROM employees WHERE email = $1 AND id <> $2", [b.email, id]))) {
        return fail(409, "Diese E-Mail-Adresse ist schon vergeben.");
      }

      const sets: string[] = [];
      const vals: unknown[] = [id];
      const set = (col: string, v: unknown) => {
        vals.push(v);
        sets.push(`${col} = $${vals.length}`);
      };
      if (b.name !== undefined) set("name", b.name);
      if (b.email !== undefined) set("email", b.email);
      if (b.phone !== undefined) set("phone", b.phone);
      if (b.role !== undefined) set("role", b.role);
      if (b.trade !== undefined) set("trade", b.trade);
      if (b.reportRequired !== undefined) set("report_required", b.reportRequired);
      if (b.locked !== undefined) set("locked", b.locked);

      let password: string | null = null;
      if (b.resetPassword) {
        password = temporaryPassword();
        set("password_hash", await bcrypt.hash(password, 12));
        set("must_change_password", true);
      }
      // Sperren, Passwort zurücksetzen und "Geräte abmelden" machen alle bestehenden Anmeldungen ungültig.
      if (b.logoutDevices || b.resetPassword || b.locked) sets.push("session_version = session_version + 1");
      if (!sets.length) return fail(400, "Nichts zu ändern.");
      sets.push("updated_at = now()");

      await pool.query(`UPDATE employees SET ${sets.join(", ")} WHERE id = $1`, vals);
      const { resetPassword, ...changes } = b;
      await audit(admin.id, "user_updated", "employee", id, { ...changes, resetPassword: !!resetPassword });
      return ok({ ok: true, temporaryPassword: password });
    },
    { manager: true }
  );
}
