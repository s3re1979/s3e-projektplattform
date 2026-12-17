import bcrypt from "bcryptjs";
import { z } from "zod";
import { audit, one, pool } from "@/lib/db";
import { createSessionToken, setSessionCookie } from "@/lib/auth";
import { fail, ok } from "@/lib/http";

const Body = z.object({ email: z.string().email(), password: z.string().min(1) });

export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, "E-Mail und Passwort angeben.");
  const { email, password } = parsed.data;
  const user = await one<{ id: string; password_hash: string | null; locked: boolean; session_version: number; role: string; must_change_password: boolean }>(
    "SELECT id, password_hash, locked, session_version, role, must_change_password FROM employees WHERE email = lower($1)",
    [email]
  );
  if (!user || !user.password_hash || !(await bcrypt.compare(password, user.password_hash))) {
    return fail(401, "E-Mail oder Passwort falsch.");
  }
  if (user.locked) return fail(403, "Dieser Zugang ist gesperrt. Bitte im Büro melden.");
  await setSessionCookie(await createSessionToken(user.id, user.session_version));
  await pool.query("UPDATE employees SET last_login_at = now() WHERE id = $1", [user.id]);
  await audit(user.id, "login", "employee", user.id);
  return ok({ role: user.role, mustChangePassword: user.must_change_password });
}
