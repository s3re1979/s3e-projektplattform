import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { one } from "./db";

export const SESSION_COOKIE = "s3e_session";
const MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 Tage, Monteure sollen sich selten neu anmelden

export type Role = "monteur" | "bauleitung" | "management" | "admin";

export interface CurrentUser {
  id: string;
  name: string;
  email: string | null;
  role: Role;
  reportRequired: boolean;
  mustChangePassword: boolean;
}

function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error("SESSION_SECRET fehlt oder ist kürzer als 32 Zeichen.");
  return new TextEncoder().encode(s);
}

export async function createSessionToken(employeeId: string, sessionVersion: number) {
  return new SignJWT({ v: sessionVersion })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(employeeId)
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE_SECONDS}s`)
    .sign(secret());
}

export async function setSessionCookie(token: string) {
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: MAX_AGE_SECONDS,
  });
}

export async function clearSessionCookie() {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
}

/** Liest den angemeldeten Benutzer aus dem Cookie; gesperrte oder abgemeldete Geräte zählen nicht. */
export async function getCurrentUser(): Promise<CurrentUser | null> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    const row = await one<{
      id: string;
      name: string;
      email: string | null;
      role: Role;
      report_required: boolean;
      must_change_password: boolean;
      locked: boolean;
      session_version: number;
    }>(
      "SELECT id, name, email, role, report_required, must_change_password, locked, session_version FROM employees WHERE id = $1",
      [payload.sub]
    );
    if (!row || row.locked || row.session_version !== payload.v) return null;
    return {
      id: row.id,
      name: row.name,
      email: row.email,
      role: row.role,
      reportRequired: row.report_required,
      mustChangePassword: row.must_change_password,
    };
  } catch {
    return null;
  }
}

export function isManager(user: CurrentUser) {
  return user.role === "management" || user.role === "admin";
}
