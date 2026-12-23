/**
 * Datos de prueba para ver el panel con movimiento: pacientes, citas de los últimos 60 días y las próximas 3 semanas
 * (respetando el horario de cada odontólogo), pagos, boletas, notas clínicas, chats de WhatsApp y mensajes de la web.
 * Las boletas son solo registros: ninguna se envía a SUNAT.
 * Uso: npm run db:demo   (requiere haber corrido antes db:seed; con --force agrega aunque ya haya citas)
 */
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });

// Aleatorio con semilla: los mismos datos en cada corrida.
let seed = 20261212;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
const pick = <T>(xs: readonly T[]) => xs[Math.floor(rnd() * xs.length)];
const weighted = <T>(xs: readonly (readonly [T, number])[]) => {
  let r = rnd() * xs.reduce((a, [, w]) => a + w, 0);
  for (const [x, w] of xs) if ((r -= w) < 0) return x;
  return xs[0][0];
};

const FIRST_F = ['María', 'Rosa', 'Lucía', 'Carmen', 'Ana', 'Sofía', 'Valentina', 'Camila', 'Daniela', 'Fiorella', 'Milagros', 'Gabriela', 'Patricia', 'Claudia', 'Andrea', 'Ximena', 'Alessandra', 'Kiara'];
const FIRST_M = ['José', 'Luis', 'Carlos', 'Jorge', 'Miguel', 'Diego', 'Renzo', 'Sebastián', 'Mateo', 'Alonso', 'Piero', 'Gonzalo', 'Martín', 'Fernando', 'Raúl', 'Joaquín', 'Bruno', 'Óscar'];
const LAST = ['Quispe', 'Flores', 'Sánchez', 'Rodríguez', 'García', 'Huamán', 'Ramos', 'Torres', 'Chávez', 'Vásquez', 'Mendoza', 'Castillo', 'Rojas', 'Salazar', 'Gutiérrez', 'Espinoza', 'Paredes', 'Cárdenas', 'Villanueva', 'Ccahuana', 'Mamani', 'Zevallos', 'Alarcón', 'Benavides', 'Tello', 'Aguilar', 'Palacios', 'Núñez'];
const ALLERGIES = [null, null, null, null, 'Penicilina', 'Látex', 'AINEs (ibuprofeno)', null, 'Hipertensión controlada', null, 'Diabetes tipo 2', null];

const NOTES: Record<string, [string, string, string?][]> = {
  CONS: [
    ['Evaluación inicial', 'Paciente refiere sensibilidad al frío en sector posterior. Se observa caries oclusal en 36 y 46. Encías con leve inflamación. Se indica profilaxis y dos resinas.', '36, 46'],
    ['Evaluación y plan de tratamiento', 'Sin dolor actual. Cálculo supragingival moderado. Se entrega presupuesto: profilaxis + resina en 15.', '15'],
    ['Consulta por dolor', 'Dolor espontáneo nocturno en 26 desde hace 3 días. Prueba de frío positiva prolongada. Diagnóstico presuntivo: pulpitis irreversible. Se programa endodoncia.', '26'],
  ],
  PROF: [
    ['Profilaxis', 'Destartraje con ultrasonido y pulido. Se refuerza técnica de cepillado y uso de hilo dental. Control en 6 meses.'],
    ['Limpieza y fluorización', 'Profilaxis completa, aplicación de flúor barniz. Paciente con buena higiene.'],
  ],
  RES: [
    ['Restauración con resina', 'Resina compuesta A2 en cara oclusal, aislamiento relativo. Ajuste oclusal sin novedad.', '36'],
    ['Resina clase II', 'Restauración mesio-oclusal con matriz seccional. Paciente tolera bien el procedimiento.', '15'],
  ],
  ENDO: [['Endodoncia, primera sesión', 'Apertura cameral, conductometría y preparación biomecánica de 3 conductos. Medicación con hidróxido de calcio. Obturación temporal.', '26']],
  EXO: [['Exodoncia simple', 'Extracción de resto radicular bajo anestesia infiltrativa. Hemostasia adecuada. Se indican cuidados postoperatorios y analgésico.', '48']],
  BLAN: [['Blanqueamiento en consultorio', 'Dos ciclos de peróxido de hidrógeno 35 % con lámpara LED. Color inicial A3, final A1. Sensibilidad leve.']],
  ORTO: [
    ['Control de ortodoncia', 'Cambio de arco a 0.016 NiTi superior e inferior. Ligaduras nuevas. Buena evolución del apiñamiento anterior.'],
    ['Control mensual', 'Activación de resortes de cierre de espacios. Se recuerda uso de elásticos clase II.'],
  ],
  RX: [['Radiografía periapical', 'Radiografía digital de la pieza indicada. Sin lesiones periapicales visibles.', '46']],
};

const MESSAGES = [
  ['Rocío Benites', '987 451 220', null, 'cita', 'Hola, quisiera una cita para limpieza la próxima semana, de preferencia en la tarde.'],
  ['Martín Aguirre', null, 'martin.aguirre@gmail.com', 'presupuesto', 'Buenas tardes, ¿cuánto cuesta el tratamiento de brackets completo? Tengo 28 años.'],
  ['Elena Paz', '955 102 337', 'elenapaz@hotmail.com', 'consulta', '¿Atienden a niños de 7 años? Mi hija tiene una muela con un huequito.'],
  ['Javier Ríos', '944 870 115', null, 'cita', 'Necesito ver al Dr. Mendoza para mi control de ortodoncia, me cambié de trabajo y solo puedo sábados.'],
  ['Susana Loayza', null, 'sloayza@outlook.com', 'reclamo', 'El día de mi cita esperé 40 minutos y nadie me avisó del retraso. Quisiera que lo tomen en cuenta.'],
  ['Pedro Cáceres', '912 334 908', null, 'presupuesto', 'Me dijeron en otra clínica que necesito 3 endodoncias. ¿Podrían darme una segunda opinión y presupuesto?'],
  ['Lorena Vidal', '976 554 120', 'lorena.vidal@gmail.com', 'cita', 'Quisiera blanqueamiento antes del 20 de este mes. ¿Qué días tienen?'],
  ['Ricardo Meza', '933 210 784', null, 'otro', '¿Emiten factura a nombre de empresa? Es para el seguro de mi trabajo.'],
  ['Natalia Ortiz', null, 'nortiz@yahoo.com', 'consulta', 'Se me rompió una parte de un diente al comer. No me duele. ¿Es urgente?'],
  ['Hugo Salinas', '901 778 543', null, 'cita', 'Buenas, para una evaluación general. Puedo cualquier día en la mañana.'],
  ['Mónica Ugarte', '948 665 012', 'monica.ugarte@gmail.com', 'presupuesto', '¿Tienen precio por paquete para limpieza de toda la familia? Somos 4.'],
  ['Teresa Lazo', '987 200 341', null, 'consulta', '¿Trabajan con Rimac EPS? Gracias.'],
] as const;

/** Chats de ejemplo: [estado, sin leer, hace cuántas horas, mensajes]. IN = paciente, BOT = asistente, STAFF = recepción. */
const CHATS = [
  ['OPEN', 2, 0.4, [
    ['IN', 'Hola'],
    ['BOT', 'Soy el asistente de *Clínica Dental Aurora*. ¿En qué te ayudo?\n\n1. Pedir una cita\n2. Mis citas\n3. Servicios y precios\n4. Horario y ubicación\n5. Hablar con una persona'],
    ['IN', 'Pedir una cita'],
    ['BOT', 'Con gusto. Te paso con recepción para agendarte. Ve escribiéndonos tu nombre completo, DNI y qué días te acomodan.'],
    ['IN', 'Quisiera una limpieza, puedo jueves o viernes después de las 4'],
    ['IN', '¿El pago puede ser por Yape?'],
  ]],
  ['OPEN', 1, 2, [
    ['BOT', 'Recordatorio: mañana tienes cita en la clínica.\n\n¿Nos confirmas que vienes?'],
    ['IN', 'Cambiar o cancelar'],
    ['BOT', 'Entendido. Tu cita ya está pagada, así que recepción te escribe por aquí para reprogramarla o coordinar la devolución.'],
    ['IN', 'Me salió un viaje, ¿podría ser la próxima semana?'],
  ]],
  ['OPEN', 0, 5, [
    ['IN', 'Buenas, me quedó un poco de sensibilidad después de la curación, ¿es normal?'],
    ['STAFF', 'Hola, sí, es normal los primeros días, sobre todo con cosas frías. Si pasa de una semana o duele al morder, escríbenos y la doctora te revisa sin costo.'],
    ['IN', 'Perfecto, muchas gracias'],
  ]],
  ['BOT', 0, 20, [
    ['BOT', 'Recordatorio: mañana tienes cita en la clínica.\n\n¿Nos confirmas que vienes?'],
    ['IN', 'Confirmo asistencia'],
    ['BOT', '¡Gracias! Te esperamos.'],
  ]],
  ['BOT', 0, 27, [
    ['IN', 'Servicios y precios'],
    ['BOT', '*Servicios y precios*\n\n• Consulta y diagnóstico: S/ 50.00\n• Limpieza dental (profilaxis): S/ 120.00\n• Curación con resina: S/ 150.00\n\nLos precios incluyen IGV.'],
  ]],
  ['CLOSED', 0, 50, [
    ['IN', '¿Me pueden enviar la boleta de mi última cita?'],
    ['STAFF', 'Claro, te la enviamos ahora mismo.'],
    ['IN', 'Recibido, gracias'],
  ]],
] as const;

async function main() {
  const force = process.argv.includes('--force');
  if (!force && (await prisma.appointment.count()) > 40) {
    console.log('Ya hay citas en la base: no se agregan datos de prueba (usa --force para agregar igual).');
    return;
  }

  const dentists = await prisma.user.findMany({ where: { role: 'DENTIST', active: true }, include: { schedules: true } });
  const services = await prisma.service.findMany({ where: { active: true } });
  const svc = (code: string) => services.find((s) => s.code === code)!;
  const staff = await prisma.user.findMany({ where: { role: { in: ['ADMIN', 'RECEPTION'] } } });
  if (!dentists.length || !services.length) throw new Error('Corre primero npm run db:seed');

  // ── Pacientes ──
  const now = Date.now();
  const patients: number[] = (await prisma.patient.findMany({ select: { id: true } })).map((p) => p.id);
  for (let i = 0; i < 45; i++) {
    const female = rnd() < 0.55;
    const firstName = pick(female ? FIRST_F : FIRST_M);
    const lastName = `${pick(LAST)} ${pick(LAST)}`;
    const docNumber = String(40000000 + Math.floor(rnd() * 39999999));
    const birth = new Date(Date.UTC(1950 + Math.floor(rnd() * 62), Math.floor(rnd() * 12), 1 + Math.floor(rnd() * 28)));
    const p = await prisma.patient.upsert({
      where: { docType_docNumber: { docType: 'DNI', docNumber } },
      update: {},
      create: {
        docType: 'DNI', docNumber, firstName, lastName, sex: female ? 'F' : 'M', birthDate: birth,
        phone: `519${String(10000000 + Math.floor(rnd() * 89999999))}`,
        email: rnd() < 0.6 ? `${firstName}.${lastName.split(' ')[0]}${Math.floor(rnd() * 90 + 10)}@gmail.com`.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '') : null,
        allergies: pick(ALLERGIES),
        address: rnd() < 0.5 ? `${pick(['Av. Benavides', 'Calle Berlín', 'Av. Arequipa', 'Jr. Tacna', 'Av. Angamos Este', 'Calle Schell'])} ${100 + Math.floor(rnd() * 1800)}` : null,
        createdAt: new Date(now - Math.floor(rnd() * 120) * 86_400_000),
      },
    });
    patients.push(p.id);
  }

  // ── Citas ──
  const LIMA = 5 * 3600_000;
  const today = new Date(now - LIMA).toISOString().slice(0, 10);
  const day0 = new Date(`${today}T00:00:00-05:00`).getTime();
  const nowLimaMin = Math.floor(((now - LIMA) % 86_400_000) / 60_000);
  const methods = [['YAPE', 35], ['CASH', 20], ['CARD', 20], ['PLIN', 15], ['TRANSFER', 10]] as const;
  const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

  type Row = Parameters<typeof prisma.appointment.create>[0]['data'] & { code: string };
  const rows: Row[] = [];
  // No pisar citas que ya existan (p. ej. las creadas a mano).
  const existing = await prisma.appointment.findMany({ where: { status: { not: 'CANCELLED' } }, select: { dentistId: true, startsAt: true, endsAt: true } });
  const clashes = (dentistId: number, s: number, e: number) => existing.some((x) => x.dentistId === dentistId && x.startsAt.getTime() < e && x.endsAt.getTime() > s);
  for (let off = -60; off <= 21; off++) {
    const dayStart = day0 + off * 86_400_000;
    const weekday = new Date(dayStart - LIMA + 12 * 3600_000).getUTCDay();
    for (const d of dentists) {
      const ortho = /ortodon/i.test(d.specialty ?? '');
      const mix = ortho
        ? ([['ORTO', 55], ['CONS', 20], ['RX', 10], ['PROF', 15]] as const)
        : ([['CONS', 25], ['PROF', 25], ['RES', 22], ['ENDO', 10], ['EXO', 8], ['BLAN', 5], ['RX', 5]] as const);
      const fill = off < 0 ? 0.62 : off === 0 ? 0.7 : Math.max(0.15, 0.6 - off * 0.025); // el futuro lejano tiene menos reservas
      for (const b of d.schedules.filter((s) => s.weekday === weekday)) {
        let t = toMin(b.startTime);
        const end = toMin(b.endTime);
        while (t < end) {
          const code = weighted(mix);
          const s = svc(code);
          if (!s || t + s.durationMin > end) { t += 30; continue; }
          if (rnd() > fill) { t += 30; continue; }
          const startsAt = new Date(dayStart + t * 60_000);
          if (clashes(d.id, startsAt.getTime(), startsAt.getTime() + s.durationMin * 60_000)) { t += 30; continue; }
          const past = off < 0 || (off === 0 && t + s.durationMin <= nowLimaMin);
          const status = past
            ? weighted([['COMPLETED', 80], ['NO_SHOW', 7], ['CANCELLED', 13]] as const)
            : weighted([['CONFIRMED', 68], ['PENDING', 24], ['CANCELLED', 8]] as const);
          const paid = status === 'COMPLETED' || status === 'CONFIRMED' || (status === 'NO_SHOW' && rnd() < 0.5) || (status === 'CANCELLED' && past && rnd() < 0.2);
          const method = weighted(methods);
          rows.push({
            code,
            patient: { connect: { id: pick(patients) } },
            dentist: { connect: { id: d.id } },
            service: { connect: { id: s.id } },
            startsAt,
            endsAt: new Date(startsAt.getTime() + s.durationMin * 60_000),
            status,
            source: weighted([['PANEL', 70], ['WHATSAPP', 30]] as const),
            createdBy: staff.length ? { connect: { id: pick(staff).id } } : undefined,
            createdAt: new Date(startsAt.getTime() - (1 + Math.floor(rnd() * 10)) * 86_400_000),
            ...(paid
              ? {
                  paidAmount: status === 'NO_SHOW' ? Math.min(Number(s.price), 50) : Number(s.price),
                  paymentMethod: method,
                  paymentRef: method === 'CASH' ? null : String(100000 + Math.floor(rnd() * 899999)),
                  paidAt: new Date(Math.min(startsAt.getTime(), now) - Math.floor(rnd() * 3) * 86_400_000),
                }
              : {}),
          });
          t += s.durationMin;
        }
      }
    }
  }

  let notes = 0;
  for (const { code, ...data } of rows) {
    const a = await prisma.appointment.create({ data });
    if (a.status === 'COMPLETED' && rnd() < 0.55 && NOTES[code]) {
      const [title, body, teeth] = pick(NOTES[code]);
      await prisma.clinicalNote.create({ data: { patientId: a.patientId, authorId: a.dentistId, date: a.endsAt, title, body, teeth } });
      notes++;
    }
  }

  // ── Boletas de las citas atendidas del último mes, en orden de emisión ──
  const attended = await prisma.appointment.findMany({
    where: { status: 'COMPLETED', paidAt: { not: null }, startsAt: { gte: new Date(day0 - 30 * 86_400_000) }, invoices: { none: {} } },
    include: { patient: true, service: true },
    orderBy: { endsAt: 'asc' },
  });
  const cashier = staff.find((s) => s.role === 'RECEPTION') ?? staff[0];
  const round = (n: number) => Math.round(n * 100) / 100;
  let boletas = 0;
  for (const a of attended) {
    if (!cashier || rnd() < 0.1) continue; // alguna queda sin boleta, para poder emitirla desde el panel
    const total = Number(a.paidAmount);
    const subtotal = round(total / 1.18);
    const igv = round(total - subtotal);
    const { next } = await prisma.invoiceSeries.update({ where: { series: 'B001' }, data: { next: { increment: 1 } } });
    await prisma.invoice.create({
      data: {
        type: 'BOLETA', series: 'B001', number: next - 1, issuedAt: a.endsAt, createdAt: a.endsAt,
        customerDocType: '1', customerDoc: a.patient.docNumber, customerName: `${a.patient.firstName} ${a.patient.lastName}`.toUpperCase(),
        subtotal, igv, total, paymentMethod: a.paymentMethod ?? 'CASH',
        status: 'ACCEPTED', sunatMessage: 'Dato de demostración: no se envió a SUNAT',
        patientId: a.patientId, appointmentId: a.id, issuedById: cashier.id,
        items: { create: { serviceId: a.serviceId, code: a.service?.code, description: a.service?.name ?? 'Consulta odontológica', quantity: 1, unitPrice: total, unitValue: total / 1.18, lineValue: subtotal, igv } },
      },
    });
    boletas++;
  }

  // ── WhatsApp ──
  const contacts = await prisma.patient.findMany({ where: { phone: { not: null } }, orderBy: { id: 'desc' }, take: CHATS.length });
  for (const [i, p] of contacts.entries()) {
    const [status, unread, hoursAgo, messages] = CHATS[i];
    const last = now - hoursAgo * 3600_000;
    const at = (k: number) => new Date(last - (messages.length - 1 - k) * 90_000);
    const lastIn = messages.reduce((acc, [from], k) => (from === 'IN' ? k : acc), 0);
    const data = { name: p.firstName, patientId: p.id, status, unread, lastMessageAt: new Date(last), lastInboundAt: at(lastIn) };
    if (await prisma.waConversation.count({ where: { phone: p.phone! } })) continue;
    await prisma.waConversation.create({
      data: {
        ...data, phone: p.phone!, botState: { step: 'menu' }, createdAt: at(0),
        messages: { create: messages.map(([from, body], k) => ({ direction: from === 'IN' ? 'IN' as const : 'OUT' as const, body, createdAt: at(k), status: from === 'IN' ? null : 'read', sentById: from === 'STAFF' ? cashier?.id : null })) },
      },
    });
  }

  // ── Mensajes de la web ──
  for (const [i, [name, phone, email, topic, body]] of MESSAGES.entries()) {
    await prisma.contactMessage.create({
      data: {
        name, phone, email, topic, body,
        createdAt: new Date(now - (i * 0.7 + rnd()) * 86_400_000),
        readAt: i >= 5 ? new Date(now - i * 0.5 * 86_400_000) : null,
      },
    });
  }

  console.log(`Listo: ${patients.length} pacientes, ${rows.length} citas, ${boletas} boletas, ${notes} notas clínicas, ${contacts.length} chats y ${MESSAGES.length} mensajes.`);
}

main().finally(() => prisma.$disconnect());
