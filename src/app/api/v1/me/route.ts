import bcrypt from "bcryptjs";
import { z } from "zod";
import { audit, pool } from "@/lib/db";
import { ok, withUser } from "@/lib/http";

export function GET() {
  return withUser(async (user) => ok(user));
}

const PasswordBody = z.object({ newPassword: z.string().min(8, "Mindestens 8 Zeichen.") });

/** Eigenes Passwort ändern (Pflicht nach Erstanmeldung oder Zurücksetzen). */
export function PATCH(req: Request) {
  return withUser(async (user) => {
    const { newPassword } = PasswordBody.parse(await req.json());
    const hash = await bcrypt.hash(newPassword, 12);
    await pool.query("UPDATE employees SET password_hash = $2, must_change_password = false, updated_at = now() WHERE id = $1", [user.id, hash]);
    await audit(user.id, "password_changed", "employee", user.id);
    return ok({ ok: true });
  });
}
