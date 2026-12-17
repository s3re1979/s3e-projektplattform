/**
 * Odoo-Anbindung über die JSON-2-Schnittstelle von Odoo 19 (/json/2/<modell>/<methode>).
 * Authentifizierung per API-Schlüssel; alle Aufrufe sind fest auf den Mandanten ODOO_COMPANY_ID beschränkt.
 */

export class OdooError extends Error {}

function cfg() {
  const url = process.env.ODOO_URL?.replace(/\/$/, "");
  const db = process.env.ODOO_DB;
  const key = process.env.ODOO_API_KEY;
  const companyId = Number(process.env.ODOO_COMPANY_ID);
  if (!url || !db || !key || !Number.isInteger(companyId)) {
    throw new OdooError("Odoo ist nicht konfiguriert (ODOO_URL, ODOO_DB, ODOO_API_KEY, ODOO_COMPANY_ID).");
  }
  return { url, db, key, companyId };
}

export function odooCompanyId() {
  return cfg().companyId;
}

export function odooPushEnabled() {
  return process.env.ODOO_PUSH_ENABLED === "true";
}

export async function odooCall<T>(model: string, method: string, body: Record<string, unknown>): Promise<T> {
  const { url, db, key, companyId } = cfg();
  let res: Response;
  try {
    res = await fetch(`${url}/json/2/${model}/${method}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      Authorization: `bearer ${key}`,
      "X-Odoo-Database": db,
    },
    body: JSON.stringify({
      ...body,
      context: { allowed_company_ids: [companyId], lang: "de_DE", tz: "Europe/Vienna", ...(body.context as object) },
    }),
    cache: "no-store",
    });
  } catch (err) {
    throw new OdooError(`Odoo ist nicht erreichbar (${url}): ${err instanceof Error ? (err.cause as Error)?.message ?? err.message : err}`);
  }
  const text = await res.text();
  if (!res.ok) {
    let msg = text;
    try {
      msg = JSON.parse(text).message ?? text;
    } catch {}
    throw new OdooError(`Odoo ${model}.${method}: HTTP ${res.status} ${msg}`.slice(0, 500));
  }
  return JSON.parse(text) as T;
}

export function searchRead<T>(model: string, domain: unknown[], fields: string[], limit?: number) {
  return odooCall<T[]>(model, "search_read", { domain, fields, ...(limit ? { limit } : {}) });
}

export async function create(model: string, vals: Record<string, unknown>): Promise<number> {
  const ids = await odooCall<number[]>(model, "create", { vals_list: [vals] });
  return ids[0];
}

/** Odoo erwartet UTC im Format "YYYY-MM-DD HH:MM:SS". */
export function odooDatetime(d: Date) {
  return d.toISOString().slice(0, 19).replace("T", " ");
}
