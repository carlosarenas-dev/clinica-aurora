/**
 * Fotos de prueba para los pacientes de demostración (retratos libres de randomuser.me).
 * Uso: npm run db:photos   (añade --force para reemplazar las que ya hay)
 */
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { PrismaClient } from '../src/generated/prisma/client.js';

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });
const ROOT = resolve(process.env.STORAGE_DIR ?? 'storage');
const force = process.argv.includes('--force');

/** Sexo probable por el nombre, solo si el registro no lo tiene. */
const guessSex = (name: string) => (/a$/i.test(name.trim().split(/\s+/)[0]) ? 'F' : 'M');

async function main() {
  const patients = await prisma.patient.findMany({ where: force ? {} : { photo: null }, orderBy: { id: 'asc' } });
  const used = { F: 0, M: 0 };
  let done = 0;
  for (const p of patients) {
    const sex = p.sex === 'F' || p.sex === 'M' ? p.sex : guessSex(p.firstName);
    const n = (used[sex]++ * 3 + 5) % 100; // sin repetir dentro de cada grupo (hasta ~33 por sexo)
    const url = `https://randomuser.me/api/portraits/${sex === 'F' ? 'women' : 'men'}/${n}.jpg`;
    const res = await fetch(url);
    if (!res.ok) { console.warn(`No se pudo descargar ${url}`); continue; }
    const key = `patients/${p.id}/foto-demo.jpg`;
    await mkdir(join(ROOT, 'patients', String(p.id)), { recursive: true });
    await writeFile(join(ROOT, key), Buffer.from(await res.arrayBuffer()));
    await prisma.patient.update({ where: { id: p.id }, data: { photo: key, sex: p.sex ?? sex } });
    done++;
  }
  console.log(`Fotos asignadas: ${done} de ${patients.length} pacientes`);
}

main().finally(() => prisma.$disconnect());
