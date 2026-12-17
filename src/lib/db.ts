import { Pool, type QueryResultRow } from "pg";

const globalForPool = globalThis as unknown as { s3ePool?: Pool };

export const pool =
  globalForPool.s3ePool ??
  new Pool({ connectionString: process.env.DATABASE_URL, max: 10 });

if (process.env.NODE_ENV !== "production") globalForPool.s3ePool = pool;

export async function query<T extends QueryResultRow>(sql: string, params: unknown[] = []) {
  const res = await pool.query<T>(sql, params);
  return res.rows;
}

export async function one<T extends QueryResultRow>(sql: string, params: unknown[] = []) {
  const rows = await query<T>(sql, params);
  return rows[0] ?? null;
}

export async function audit(
  actorId: string | null,
  action: string,
  targetType: string,
  targetId: string,
  details?: Record<string, unknown>
) {
  await pool.query(
    "INSERT INTO audit_log (actor_id, action, target_type, target_id, details) VALUES ($1, $2, $3, $4, $5)",
    [actorId, action, targetType, targetId, details ? JSON.stringify(details) : null]
  );
}
