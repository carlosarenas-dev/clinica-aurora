import { createHmac } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { SunatService } from '../src/billing/sunat.service.js';
import { SunatError, type CdrResult } from '../src/billing/sunat/sunat-client.js';
import { addDays, limaDateTime, toLima } from '../src/common/time.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { configureApp } from '../src/setup.js';

/** Firma de verdad, pero no sale a la red: la prueba decide si SUNAT responde. */
class FakeSunat extends SunatService {
  down = false;
  override send(): Promise<CdrResult> {
    if (this.down) return Promise.reject(new SunatError('red', 'SUNAT no responde'));
    return Promise.resolve({ code: '0', description: 'Aceptado', notes: [], zip: Buffer.from('cdr') });
  }
}

/** Un lunes con al menos una semana de margen: ese día atienden los dos odontólogos. */
function nextMonday() {
  let d = addDays(toLima(new Date()).date, 7);
  while (toLima(limaDateTime(d, '12:00')).weekday !== 1) d = addDays(d, 1);
  return d;
}

describe('Aurora (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  const sunat = new FakeSunat();
  const token: Record<string, string> = {};
  let dentistId: number;
  let serviceId: number;
  let patientId: number;
  const date = nextMonday();

  const http = () => request(app.getHttpServer());
  const post = (who: string, path: string, body: object = {}) => http().post(`/api${path}`).set('Authorization', `Bearer ${token[who]}`).send(body);
  const get = (who: string, path: string) => http().get(`/api${path}`).set('Authorization', `Bearer ${token[who]}`);
  const book = (time: string, extra: object = {}) => post('recepcion', '/appointments', { patientId, dentistId, serviceId, date, time, ...extra });
  const signIn = (email: string, password: string) => http().post('/api/auth/sign-in').send({ email, password });

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(SunatService).useValue(sunat).compile();
    app = configureApp(mod.createNestApplication<NestExpressApplication>({ rawBody: true }));
    await app.init();
    prisma = app.get(PrismaService);
    for (const who of ['admin', 'drmendoza', 'recepcion']) {
      token[who] = (await signIn(`${who}@clinica.test`, 'Admin12345').expect(200)).body.accessToken;
    }
    dentistId = (await prisma.user.findUniqueOrThrow({ where: { email: 'drarojas@clinica.test' } })).id;
    serviceId = (await prisma.service.findUniqueOrThrow({ where: { code: 'CONS' } })).id;
    patientId = (await prisma.patient.findFirstOrThrow({ where: { docNumber: '45879632' } })).id;
  });
  afterAll(() => app?.close());

  describe('acceso', () => {
    it('la web pública no necesita sesión; el panel sí', async () => {
      await http().get('/api/public/clinic').expect(200);
      await http().get('/api/patients').expect(401);
      await signIn('admin@clinica.test', 'incorrecta').expect(401);
    });

    it('cada rol llega solo a lo suyo', async () => {
      await get('admin', '/access').expect(200);
      await get('recepcion', '/access').expect(403);
      await get('drmendoza', '/invoices').expect(403);
      await post('drmendoza', '/appointments', { patientId, dentistId, date, time: '10:00' }).expect(403);
    });

    it('un odontólogo no cierra la cita de otro', async () => {
      const { body } = await book('17:00').expect(201);
      await post('drmendoza', `/appointments/${body.id}/finish`).expect(403);
    });
  });

  describe('agenda', () => {
    it('dos reservas simultáneas del mismo hueco: solo entra una', async () => {
      const res = await Promise.all([book('10:00'), book('10:00'), book('10:15')]);
      expect(res.map((r) => r.status).sort((a, b) => a - b)).toEqual([201, 409, 409]);
    });

    it('no agenda fuera del horario del odontólogo', async () => {
      await book('08:00').expect(400);
      await book('17:45').expect(400); // termina 18:15 y atiende hasta las 18:00
    });
  });

  describe('caja', () => {
    it('cobrar emite la boleta con el IGV desglosado', async () => {
      const { body: a } = await book('11:00').expect(201);
      expect(a.status).toBe('PENDING');
      const { body: paid } = await post('recepcion', `/appointments/${a.id}/payment`, { amount: 50, method: 'YAPE', invoice: {} }).expect(201);
      expect(paid.status).toBe('CONFIRMED');
      const { body: inv } = await get('recepcion', `/invoices/${paid.invoices[0].id}`).expect(200);
      expect(inv).toMatchObject({ type: 'BOLETA', status: 'ACCEPTED', customerDoc: '45879632' });
      expect([inv.subtotal, inv.igv, inv.total].map(Number)).toEqual([42.37, 7.63, 50]);
    });

    it('dos cobros simultáneos de una cita: solo se registra uno', async () => {
      const { body: a } = await book('12:00').expect(201);
      const pay = () => post('recepcion', `/appointments/${a.id}/payment`, { amount: 50, method: 'CASH', invoice: {} });
      const res = await Promise.all([pay(), pay(), pay()]);
      expect(res.map((r) => r.status).sort((a, b) => a - b)).toEqual([201, 400, 400]);
      expect(await prisma.invoice.count({ where: { appointmentId: a.id } })).toBe(1);
    });

    it('la devolución anula la boleta aunque SUNAT falle y la nota se reenvíe después', async () => {
      const { body: a } = await book('13:00', { payment: { amount: 50, method: 'CARD', invoice: {} } }).expect(201);
      const boletaId = a.invoices[0].id;
      await post('recepcion', `/appointments/${a.id}/cancel`).expect(400); // hay que decidir qué pasa con el dinero

      sunat.down = true;
      try {
        await post('recepcion', `/appointments/${a.id}/cancel`, { refund: true }).expect(201);
      } finally {
        sunat.down = false;
      }
      const note = await prisma.invoice.findFirstOrThrow({ where: { refInvoiceId: boletaId } });
      expect(note.status).toBe('ERROR');
      expect((await prisma.invoice.findUniqueOrThrow({ where: { id: boletaId } })).status).toBe('ACCEPTED');

      await post('recepcion', `/invoices/${note.id}/resend`).expect(200);
      expect((await prisma.invoice.findUniqueOrThrow({ where: { id: boletaId } })).status).toBe('VOIDED');
    });
  });

  describe('WhatsApp', () => {
    const payload = JSON.stringify({ entry: [{ changes: [{ value: { messages: [{ id: 'wamid.1', from: '51912345678', type: 'text', text: { body: 'hola' } }] } }] }] });
    const send = (secret: string) =>
      http().post('/api/whatsapp/webhook').set('Content-Type', 'application/json')
        .set('X-Hub-Signature-256', `sha256=${createHmac('sha256', secret).update(payload).digest('hex')}`).send(payload);

    it('rechaza mensajes sin la firma de Meta', () => send('otro-secreto').expect(403));

    it('responde el menú una sola vez aunque Meta repita el aviso', async () => {
      const where = { conversation: { phone: '51912345678' }, body: { contains: 'Soy el asistente' } };
      await send('secreto-de-pruebas').expect(200);
      await vi.waitFor(async () => expect(await prisma.waMessage.count({ where })).toBe(1), { timeout: 3000 });
      await send('secreto-de-pruebas').expect(200);
      await new Promise((r) => setTimeout(r, 300));
      expect(await prisma.waMessage.count({ where })).toBe(1);
    });
  });
});
