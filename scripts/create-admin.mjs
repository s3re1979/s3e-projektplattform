// Legt einen Administrator für das Dashboard an oder setzt sein Passwort neu.
// Aufruf: npm run user:admin -- "Name" email@firma.at Passwort
import bcrypt from "bcryptjs";
import pg from "pg";

const [name, email, password] = process.argv.slice(2);
if (!name || !email || !password || password.length < 8) {
  console.error('Aufruf: npm run user:admin -- "Name" email@firma.at Passwort(min. 8 Zeichen)');
  process.exit(1);
}
const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
const hash = await bcrypt.hash(password, 12);
await client.query(
  `INSERT INTO employees (name, email, role, report_required, password_hash, must_change_password)
   VALUES ($1, lower($2), 'admin', false, $3, false)
   ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash, role = 'admin', locked = false, updated_at = now()`,
  [name, email, hash]
);
console.log(`Administrator ${email} ist angelegt.`);
await client.end();
