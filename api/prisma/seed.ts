/**
 * Datos de demostración de una clínica ficticia.
 * Uso: npx prisma db seed   (usuario admin: admin@clinica.test / Admin12345; con DEMO=1 la clave es «admin»)
 */
import 'dotenv/config';
import { PasswordHasher } from '@nestjs/authentication';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });
const hasher = new PasswordHasher();

const weekdays = [1, 2, 3, 4, 5];

async function main() {
  const clinicData = {
    tradeName: 'Clínica Dental Aurora',
    legalName: 'AURORA SALUD ORAL S.A.C.',
    ruc: '20123456789',
    address: 'Calle Elías Aguirre 141, piso 4, Miraflores',
    ubigeo: '150122',
    district: 'MIRAFLORES',
    province: 'LIMA',
    department: 'LIMA',
    phone: '+51 946 318 205',
    email: 'hola@auroradental.pe',
  };
  // Los datos de contacto se refrescan también en una base ya sembrada.
  await prisma.clinic.upsert({
    where: { id: 1 },
    update: { address: clinicData.address, phone: clinicData.phone, email: clinicData.email },
    create: clinicData,
  });

  for (const [type, series] of [['FACTURA', 'F001'], ['BOLETA', 'B001'], ['NOTA_CREDITO', 'FC01'], ['NOTA_CREDITO', 'BC01']] as const) {
    await prisma.invoiceSeries.upsert({ where: { series }, update: {}, create: { type, series } });
  }

  const pass = await hasher.hash(process.env.DEMO === '1' ? 'admin' : 'Admin12345');
  const staff = [
    { email: 'admin@clinica.test', firstName: 'Lucía', lastName: 'Paredes', role: 'ADMIN' as const },
    { email: 'drmendoza@clinica.test', firstName: 'Andrés', lastName: 'Mendoza', role: 'DENTIST' as const, specialty: 'Ortodoncia', color: '#3b6fd8', license: 'COP 21457 · RNE 1893',
      bio: 'Ortodoncista por la Universidad Nacional Mayor de San Marcos. Lleva casos de brackets y alineadores en adolescentes y adultos, y es quien más paciencia le tiene a los controles mensuales.',
      schedules: weekdays.flatMap((weekday) => [{ weekday, startTime: '09:00', endTime: '13:00' }, { weekday, startTime: '15:00', endTime: '19:00' }]) },
    { email: 'drarojas@clinica.test', firstName: 'Valeria', lastName: 'Rojas', role: 'DENTIST' as const, specialty: 'Odontología general', color: '#c2577a', license: 'COP 15982',
      bio: 'Cirujana dentista por la Universidad Peruana Cayetano Heredia y fundadora de Aurora. Atiende rehabilitación, endodoncia y a casi todos los pacientes que llegan con miedo al sillón.',
      schedules: [...weekdays, 6].map((weekday) => ({ weekday, startTime: '10:00', endTime: weekday === 6 ? '14:00' : '18:00' })) },
    { email: 'recepcion@clinica.test', firstName: 'Carmen', lastName: 'Quispe', role: 'RECEPTION' as const },
  ];
  for (const { schedules, ...u } of staff) {
    await prisma.user.upsert({
      where: { email: u.email },
      update: { license: u.license, bio: u.bio },
      create: { ...u, passwordHash: pass, schedules: schedules ? { create: schedules } : undefined },
    });
  }

  const services = [
    ['CONS', 'Consulta y diagnóstico', 'Evaluación completa, odontograma y plan de tratamiento.', 30, 50],
    ['PROF', 'Limpieza dental (profilaxis)', 'Destartraje con ultrasonido y pulido.', 45, 120],
    ['RES', 'Curación con resina', 'Restauración estética de una pieza.', 45, 150],
    ['ENDO', 'Endodoncia', 'Tratamiento de conducto (por sesión).', 90, 450],
    ['EXO', 'Extracción simple', 'Exodoncia de pieza erupcionada.', 30, 130],
    ['BLAN', 'Blanqueamiento', 'Blanqueamiento en consultorio con lámpara LED.', 60, 600],
    ['ORTO', 'Control de ortodoncia', 'Control mensual de brackets.', 30, 150],
    ['RX', 'Radiografía periapical', 'Radiografía digital de una pieza.', 15, 30],
  ] as const;
  for (const [code, name, description, durationMin, price] of services) {
    await prisma.service.upsert({ where: { code }, update: {}, create: { code, name, description, durationMin, price } });
  }

  const patients = [
    ['45879632', 'José', 'Huamán Torres', '51912345678'],
    ['70123456', 'María', 'Gutiérrez Salas', '51923456789'],
    ['41236587', 'Rosa', 'Chávez Ramos', '51934567890'],
  ] as const;
  for (const [docNumber, firstName, lastName, phone] of patients) {
    await prisma.patient.upsert({
      where: { docType_docNumber: { docType: 'DNI', docNumber } },
      update: {},
      create: { docNumber, firstName, lastName, phone },
    });
  }
  console.log('Seed listo.');
}

await main();
await prisma.$disconnect();
