import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { Cron, CronExpression } from '@nestjs/schedule';
import { APPOINTMENT_CHANGED, APPOINTMENT_CREATED, type AppointmentEvent } from '../appointments/appointment.events.js';
import { appointmentInclude } from '../appointments/appointments.service.js';
import { toLima } from '../common/time.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { prettyDate } from './bot.service.js';
import { WhatsappService } from './whatsapp.service.js';

/** Avisos automáticos de citas por WhatsApp: confirmación, cambios y recordatorio del día anterior. */
@Injectable()
export class NotificationsService {
  private readonly log = new Logger(NotificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly wa: WhatsappService,
  ) {}

  @OnEvent(APPOINTMENT_CREATED, { async: true, suppressErrors: true })
  async created(e: AppointmentEvent) {
    if (e.source === 'WHATSAPP') return; // el bot ya respondió en la conversación
    const a = await this.load(e.appointmentId);
    if (!a?.patient.phone) return;
    const t = toLima(a.startsAt);
    const paid = a.paidAt ? `\nPago recibido: S/ ${Number(a.paidAmount).toFixed(2)}` : '';
    const tail = a.paidAt
      ? 'Tu hora quedó separada. ¿Nos confirmas tu asistencia?'
      : 'La hora queda separada en cuanto recibamos tu pago. Si tienes dudas, respóndenos por aquí.';
    await this.safe(() =>
      this.wa.notify(
        a.patient.phone!,
        {
          kind: 'buttons',
          body: `Hola ${a.patient.firstName}. Te registramos una cita:\n\n*${a.service?.name ?? 'Consulta'}*\n${prettyDate(t.date)} a las ${t.time}\nDr(a). ${a.dentist.firstName} ${a.dentist.lastName}${paid}\n\n${tail}`,
          options: a.paidAt
            ? [{ id: `rc:${a.id}`, title: 'Confirmo asistencia' }, { id: `rx:${a.id}`, title: 'Cambiar o cancelar' }]
            : [{ id: `rp:${a.id}`, title: 'Ya pagué' }, { id: `rx:${a.id}`, title: 'Cancelar cita' }],
        },
        { params: [a.patient.firstName, prettyDate(t.date), t.time, a.service?.name ?? 'Consulta'] },
      ),
    );
  }

  @OnEvent(APPOINTMENT_CHANGED, { async: true, suppressErrors: true })
  async changed(e: AppointmentEvent) {
    if (e.source === 'WHATSAPP') return;
    const a = await this.load(e.appointmentId);
    if (!a?.patient.phone) return;
    if (e.kind === 'confirmed') {
      // Solo se avisa cuando la confirmación viene de un pago registrado en caja.
      if (!a.paidAt) return;
      const t = toLima(a.startsAt);
      await this.safe(() =>
        this.wa.notify(a.patient.phone!, {
          kind: 'text',
          body: `Hola ${a.patient.firstName}, recibimos tu pago de S/ ${Number(a.paidAmount).toFixed(2)}.\nTu cita del ${prettyDate(t.date)} a las ${t.time} quedó separada. Te recordaremos un día antes.`,
        }),
      );
      return;
    }
    const t = toLima(a.startsAt);
    const body =
      e.kind === 'cancelled'
        ? `Hola ${a.patient.firstName}, tu cita del ${prettyDate(t.date)} a las ${t.time} fue cancelada. Escríbenos si deseas reprogramarla.`
        : `Hola ${a.patient.firstName}, tu cita fue reprogramada para el *${prettyDate(t.date)} a las ${t.time}* con Dr(a). ${a.dentist.firstName} ${a.dentist.lastName}.`;
    await this.safe(() => this.wa.notify(a.patient.phone!, { kind: 'text', body }));
  }

  /** Cada 10 min: recordatorio a las citas que empiezan entre 20 y 28 h desde ahora. */
  @Cron(CronExpression.EVERY_10_MINUTES)
  async reminders() {
    const now = Date.now();
    const due = await this.prisma.appointment.findMany({
      where: { status: { in: ['PENDING', 'CONFIRMED'] }, reminderSentAt: null, startsAt: { gte: new Date(now + 20 * 3600_000), lte: new Date(now + 28 * 3600_000) } },
      include: appointmentInclude,
      take: 50,
    });
    const phone = due.length ? (await this.prisma.clinic.findFirst({ select: { phone: true } }))?.phone : null;
    const pay = phone ? ` al ${phone}` : '';
    for (const a of due) {
      if (!a.patient.phone) continue;
      const t = toLima(a.startsAt);
      // Pagada: solo se pregunta si viene. Sin pagar: se avisa que la hora aún no está asegurada.
      const body = a.paidAt
        ? `Recordatorio: ${a.patient.firstName}, mañana tienes cita en la clínica.\n\n*${a.service?.name ?? 'Consulta'}*\n${prettyDate(t.date)} a las ${t.time}\n\n¿Nos confirmas que vienes?`
        : `${a.patient.firstName}, mañana tienes cita (${prettyDate(t.date)} a las ${t.time}), pero aún no recibimos el pago, así que la hora no está asegurada.\n\nPuedes pagar por Yape o Plin${pay} y enviarnos la captura por aquí.`;
      const sent = await this.safe(() =>
        this.wa.notify(
          a.patient.phone!,
          {
            kind: 'buttons',
            body,
            options: a.paidAt
              ? [{ id: `rc:${a.id}`, title: 'Confirmo asistencia' }, { id: `rx:${a.id}`, title: 'Cambiar o cancelar' }]
              : [{ id: `rp:${a.id}`, title: 'Ya pagué' }, { id: `rx:${a.id}`, title: 'Cancelar cita' }],
          },
          { params: [a.patient.firstName, prettyDate(t.date), t.time, a.service?.name ?? 'Consulta'] },
        ),
      );
      if (sent) await this.prisma.appointment.update({ where: { id: a.id }, data: { reminderSentAt: new Date() } });
    }
    if (due.length) this.log.log(`Recordatorios procesados: ${due.length}`);
  }

  private load(id: number) {
    return this.prisma.appointment.findUnique({ where: { id }, include: appointmentInclude });
  }

  private async safe<T>(fn: () => Promise<T>) {
    try {
      return await fn();
    } catch (e) {
      this.log.warn(`Aviso no enviado: ${(e as Error).message}`);
      return null;
    }
  }
}
