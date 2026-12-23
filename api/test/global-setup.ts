import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import pg from 'pg';

/** Deja la base de pruebas migrada, vacía y sembrada, y crea un certificado autofirmado. */
export default async function setup() {
  const url = process.env.TEST_DATABASE_URL ?? 'postgresql://dental:dental@localhost:5432/dental_test';
  if (!new URL(url).pathname.endsWith('_test')) throw new Error('La base de las pruebas e2e debe terminar en «_test»: se vacía en cada corrida');
  const env = { ...process.env, DATABASE_URL: url };
  const run = (cmd: string, args: string[]) => execFileSync(cmd, args, { env, stdio: 'pipe' });

  run('npx', ['prisma', 'migrate', 'deploy']);
  const db = new pg.Client({ connectionString: url });
  await db.connect();
  const { rows } = await db.query<{ t: string }>(`SELECT quote_ident(tablename) AS t FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`);
  await db.query(`TRUNCATE ${rows.map((r) => r.t).join(', ')} RESTART IDENTITY CASCADE`);
  await db.end();
  run('npx', ['prisma', 'db', 'seed']);

  const dir = 'node_modules/.cache/aurora-e2e';
  mkdirSync(dir, { recursive: true });
  run('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-keyout', `${dir}/key.pem`, '-out', `${dir}/cert.pem`, '-subj', '/CN=20123456789']);
}
