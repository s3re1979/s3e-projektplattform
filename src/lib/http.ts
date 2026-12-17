import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { getCurrentUser, isManager, type CurrentUser } from "./auth";

export function fail(status: number, message: string, extra?: Record<string, unknown>) {
  return NextResponse.json({ error: message, ...extra }, { status });
}

export function ok(data: unknown, status = 200) {
  return NextResponse.json(data, { status });
}

type Handler = (user: CurrentUser) => Promise<Response>;

/** Schützt eine Route: angemeldet, optional nur Management/Admin. */
export async function withUser(handler: Handler, opts: { manager?: boolean } = {}) {
  const user = await getCurrentUser();
  if (!user) return fail(401, "Nicht angemeldet.");
  if (opts.manager && !isManager(user)) return fail(403, "Keine Berechtigung.");
  try {
    return await handler(user);
  } catch (err) {
    if (err instanceof ZodError) return fail(400, "Ungültige Eingabe.", { issues: err.issues });
    console.error(err);
    return fail(500, "Interner Fehler.");
  }
}
