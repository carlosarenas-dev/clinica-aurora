import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Cron } from '@nestjs/schedule';
import { BillingService } from '../billing/billing.service.js';
import { ClinicService } from '../clinic/clinic.service.js';
import { addDays } from '../common/time.js';
import { hhmm, limaDateTime, limaDayRange, minutes, toLima } from '../common/time.js';
import type { AppointmentStatus, Channel, InvoiceStatus } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { APPOINTMENT_CHANGED, APPOINTMENT_CREATED, type AppointmentEvent } from './appointment.events.js';
import type { AvailabilityQuery, CancelInput, CreateAppointment, FinishInput, InvoiceOpt, PaymentInput, RangeQuery, UpdateAppointment } from './appointments.schemas.js';

const ACTIVE: AppointmentStatus[] = ['PENDING', 'CONFIRMED', 'COMPLETED'];

export const appointmentInclude = {
  patient: { select: { id: true, firstName: true, lastName: true, phone: true, docNumber: true, photo: true } },
  dentist: { select: { id: true, firstName: true, lastName: true, color: true } },
  service: { select: { id: true, name: true, price: true, durationMin: true } },
  // Comprobante vigente de la cita (para saber si un cobro ya tiene boleta).
  invoices: { where: { type: { not: 'NOTA_CREDITO' }, status: { notIn: ['VOIDED', 'REJECTED'] as InvoiceStatus[] } }, select: { id: true, series: true, number: true, type: true, status: true } },
} as const;

export interface Slot {
  time: string;
  dentistId: number;
}

@Injectable()
export class AppointmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clinic: ClinicService,
    private readonly events: EventEmitter2,
    private readonly billing: BillingService,
  ) {}

  list({ from, to, dentistId }: RangeQuery) {
    const start = limaDayRange(from).start;
    const end = limaDayRange(to).end;
    return this.prisma.appointment.findMany({
      where: { startsAt: { gte: start, lt: end }, ...(dentistId ? { dentistId } : {}) },
      include: appointmentInclude,
      orderBy: { startsAt: 'asc' },
    });
  }

  async get(id: number) {
    const a = await this.prisma.appointment.findUnique({ where: { id }, include: appointmentInclude });
    if (!a) throw new NotFoundException('Cita no encontrada');
    return a;
  }

  /** Plan del día de un odontólogo: bloques laborales, citas ocupadas y horas libres (para el selector de hora). */
  async dayPlan(date: string, dentistId: number, serviceId?: number, exceptId?: number) {
    const weekday = toLima(limaDateTime(date, '12:00')).weekday;
    const { start, end } = limaDayRange(date);
    const [blocks, busy, duration] = await Promise.all([
      this.prisma.staffSchedule.findMany({ where: { userId: dentistId, weekday }, orderBy: { startTime: 'asc' } }),
      this.prisma.appointment.findMany({
        where: { dentistId, status: { in: ACTIVE }, startsAt: { lt: end }, endsAt: { gt: start }, ...(exceptId ? { id: { not: exceptId } } : {}) },
        select: { startsAt: true, endsAt: true },
      }),
      this.duration(serviceId),
    ]);
    const busyMin = busy.map((b) => [minutes(toLima(b.startsAt).time), minutes(toLima(b.endsAt).time) || 24 * 60]);
    const free: string[] = [];
    for (const b of blocks) {
      for (let t = minutes(b.startTime); t + duration <= minutes(b.endTime); t += 15) {
        if (!busyMin.some(([s, e]) => t < e && t + duration > s)) free.push(hhmm(t));
      }
    }
    return {
      duration,
      blocks: blocks.map((b) => ({ start: b.startTime, end: b.endTime })),
      busy: busyMin.map(([s, e]) => ({ start: hhmm(s), end: hhmm(e) })),
      free,
    };
  }

  /** Horarios libres de un día, por odontólogo, para la duración del servicio. */
  async availability({ date, serviceId, dentistId }: AvailabilityQuery, leadMinutes = 30): Promise<Slot[]> {
    const clinic = await this.clinic.get();
    const duration = serviceId
      ? ((await this.prisma.service.findUnique({ where: { id: serviceId } }))?.durationMin ?? clinic.slotMinutes)
      : clinic.slotMinutes;
    const { start, end } = limaDayRange(date);
    const weekday = toLima(start).weekday;

    const dentists = await this.prisma.user.findMany({
      where: { role: 'DENTIST', active: true, ...(dentistId ? { id: dentistId } : {}) },
      select: { id: true, schedules: { where: { weekday } } },
    });
    const busy = await this.prisma.appointment.findMany({
      where: { dentistId: { in: dentists.map((d) => d.id) }, status: { in: ACTIVE }, startsAt: { lt: end }, endsAt: { gt: start } },
      select: { dentistId: true, startsAt: true, endsAt: true },
    });
    const now = Date.now() + leadMinutes * 60_000; // anticipación mínima para reservar

    const slots: Slot[] = [];
    for (const d of dentists) {
      const mine = busy.filter((b) => b.dentistId === d.id);
      for (const block of d.schedules) {
        for (let t = minutes(block.startTime); t + duration <= minutes(block.endTime); t += clinic.slotMinutes) {
          const s = limaDateTime(date, hhmm(t));
          const e = new Date(s.getTime() + duration * 60_000);
          if (s.getTime() < now) continue;
          if (mine.some((b) => b.startsAt < e && b.endsAt > s)) continue;
          slots.push({ time: hhmm(t), dentistId: d.id });
        }
      }
    }
    return slots.sort((a, b) => a.time.localeCompare(b.time) || a.dentistId - b.dentistId);
  }

  async create(input: CreateAppointment, source: Channel, createdById?: number, canInvoice = false) {
    if (input.messageId) source = 'WEB';
    const duration = await this.duration(input.serviceId, input.durationMin);
    const startsAt = limaDateTime(input.date, input.time);
    const endsAt = new Date(startsAt.getTime() + duration * 60_000);
    if (source !== 'PANEL' && startsAt.getTime() < Date.now()) throw new BadRequestException('La hora ya pasó');

    const appt = await this.prisma.$transaction(async (tx) => {
      // Bloqueo por odontólogo: dos reservas simultáneas no pueden ocupar el mismo hueco.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${input.dentistId})`;
      await this.assertFree(tx, input.dentistId, startsAt, endsAt);
      // Todas las citas (también las del panel) deben caer dentro del horario laboral del odontólogo ese día.
      await this.assertWithinSchedule(tx, input.dentistId, input.date, input.time, duration);
      return tx.appointment.create({
        data: {
          patientId: input.patientId, dentistId: input.dentistId, serviceId: input.serviceId,
          startsAt, endsAt, notes: input.notes, source, createdById,
          status: input.payment ? 'CONFIRMED' : 'PENDING',
          ...(input.payment
            ? { paidAmount: input.payment.amount, paymentMethod: input.payment.method, paymentRef: input.payment.ref, paidAt: new Date() }
            : {}),
        },
        include: appointmentInclude,
      });
    });
    // Lo que origina la cita queda resuelto: el control pedido o el mensaje de la web.
    if (input.followUpId) await this.prisma.followUp.updateMany({ where: { id: input.followUpId, doneAt: null }, data: { doneAt: new Date(), bookedId: appt.id } });
    if (input.messageId) await this.prisma.contactMessage.updateMany({ where: { id: input.messageId, readAt: null }, data: { readAt: new Date() } });
    this.emit(APPOINTMENT_CREATED, { appointmentId: appt.id, kind: 'created', source });
    if (input.payment?.invoice && canInvoice && createdById) await this.invoiceFor(appt.id, createdById, input.payment.invoice).catch(() => undefined);
    return this.get(appt.id);
  }

  /**
   * Comprobante de una cita pagada, con los datos del paciente: boleta con su DNI (o factura con RUC).
   * Un cobro, un comprobante: si ya tiene uno vigente no se emite otro.
   */
  async invoiceFor(id: number, userId: number, opt: InvoiceOpt = { type: 'BOLETA' }) {
    const a = await this.prisma.appointment.findUnique({
      where: { id },
      include: { patient: true, service: true, invoices: { where: { type: { not: 'NOTA_CREDITO' }, status: { notIn: ['VOIDED', 'REJECTED'] } } } },
    });
    if (!a) throw new NotFoundException('Cita no encontrada');
    if (!a.paidAt || a.refundedAt) throw new BadRequestException('La cita no tiene un pago vigente');
    if (a.invoices.length) throw new BadRequestException('Esta cita ya tiene comprobante');
    const factura = opt.type === 'FACTURA';
    const p = a.patient;
    return this.billing.create(
      {
        type: opt.type,
        patientId: p.id,
        appointmentId: a.id,
        customer: factura
          ? { docType: 'RUC', doc: opt.ruc!, name: opt.name!, address: opt.address }
          : { docType: p.docType === 'RUC' ? 'DNI' : p.docType, doc: p.docNumber, name: `${p.firstName} ${p.lastName}`.toUpperCase(), address: p.address ?? undefined },
        items: [{ serviceId: a.serviceId ?? undefined, description: a.service?.name ?? 'Consulta odontológica', quantity: 1, unitPrice: Number(a.paidAmount) }],
        paymentMethod: a.paymentMethod ?? 'CASH',
      },
      userId,
    );
  }

  /**
   * Cancela una cita. Si estaba pagada hay que decidir qué pasa con el dinero:
   * devolverlo (se anula su boleta con nota de crédito) o retenerlo (p. ej. aviso tardío).
   */
  async cancel(id: number, input: CancelInput, userId: number | undefined, source: Channel = 'PANEL') {
    const a = await this.prisma.appointment.findUnique({ where: { id }, include: { invoices: { where: { type: { not: 'NOTA_CREDITO' }, status: { in: ['ACCEPTED', 'OBSERVED'] } } } } });
    if (!a) throw new NotFoundException('Cita no encontrada');
    if (!['PENDING', 'CONFIRMED'].includes(a.status)) throw new BadRequestException('Solo se cancelan citas por atender');
    const paid = !!a.paidAt && !a.refundedAt;
    if (paid && input.refund === undefined) throw new BadRequestException('La cita está pagada: indica si se devuelve el pago');
    if (paid && input.refund) {
      for (const inv of a.invoices) await this.billing.void(inv.id, 'DEVOLUCION POR CITA CANCELADA', userId ?? a.createdById ?? 1);
    }
    await this.prisma.appointment.update({
      where: { id },
      data: { status: 'CANCELLED', changeRequestedAt: null, ...(paid && input.refund ? { refundedAt: new Date() } : {}) },
    });
    await this.prisma.followUp.updateMany({ where: { bookedId: id }, data: { doneAt: null, bookedId: null } });
    this.emit(APPOINTMENT_CHANGED, { appointmentId: id, kind: 'cancelled', source });
    return this.get(id);
  }

  /**
   * El odontólogo termina la consulta en un paso: queda Atendida, con su nota clínica (opcional)
   * y, si hace falta, el pedido de control para que recepción lo agende.
   */
  async finish(id: number, userId: number, input: FinishInput) {
    const a = await this.get(id);
    if (!['PENDING', 'CONFIRMED', 'COMPLETED'].includes(a.status)) throw new BadRequestException('La cita no está activa');
    await this.prisma.$transaction(async (tx) => {
      await tx.appointment.update({ where: { id }, data: { status: 'COMPLETED' } });
      if (input.note) {
        await tx.clinicalNote.create({
          data: { patientId: a.patientId, authorId: userId, appointmentId: id, title: a.service?.name ?? 'Consulta', body: input.note, teeth: input.teeth || null },
        });
      }
      if (input.followUp) {
        const due = addDays(toLima(a.startsAt).date, input.followUp.weeks * 7);
        await tx.followUp.create({
          data: {
            patientId: a.patientId, dentistId: a.dentistId, serviceId: input.followUp.serviceId ?? a.serviceId,
            dueDate: new Date(`${due}T12:00:00Z`), note: input.followUp.note, fromId: id,
          },
        });
      }
    });
    return this.get(id);
  }

  /**
   * Cierre automático cada noche: nadie tiene que acordarse de cerrar citas.
   * Si el paciente llegó (o el odontólogo ya la cerró) queda Atendida; si no llegó, No asistió.
   */
  @Cron('30 23 * * *', { timeZone: 'America/Lima' })
  async closeDay() {
    const now = new Date();
    const open = { status: { in: ['PENDING', 'CONFIRMED'] as AppointmentStatus[] }, endsAt: { lt: now } };
    const [done, missed] = await this.prisma.$transaction([
      this.prisma.appointment.updateMany({ where: { ...open, arrivedAt: { not: null } }, data: { status: 'COMPLETED' } }),
      this.prisma.appointment.updateMany({ where: { ...open, arrivedAt: null }, data: { status: 'NO_SHOW' } }),
    ]);
    return { completed: done.count, noShow: missed.count };
  }

  /** Llegada a la clínica (recepción o asistencia). El odontólogo lo ve como «en sala». */
  async arrive(id: number, undo = false) {
    await this.prisma.appointment.update({ where: { id }, data: { arrivedAt: undo ? null : new Date() } });
    return this.get(id);
  }

  /** Respuestas del paciente por WhatsApp. Confirmar asistencia no tiene nada que ver con el pago. */
  async patientConfirm(id: number) {
    await this.prisma.appointment.update({ where: { id }, data: { patientConfirmedAt: new Date() } });
  }
  async requestChange(id: number) {
    await this.prisma.appointment.update({ where: { id }, data: { changeRequestedAt: new Date() } });
  }

  /** Controles pedidos por los odontólogos que aún no se agendan, del más urgente al menos. */
  openFollowUps() {
    return this.prisma.followUp.findMany({
      where: { doneAt: null },
      include: {
        patient: { select: { id: true, firstName: true, lastName: true, phone: true, docNumber: true, photo: true } },
        dentist: { select: { id: true, firstName: true, lastName: true, color: true } },
        service: { select: { id: true, name: true, price: true, durationMin: true } },
      },
      orderBy: { dueDate: 'asc' },
      take: 50,
    });
  }
  dismissFollowUp(id: number) {
    return this.prisma.followUp.update({ where: { id }, data: { doneAt: new Date() } });
  }

  /** Registra el pago de una cita pendiente y la confirma. */
  async pay(id: number, p: PaymentInput, userId?: number, canInvoice = false) {
    const current = await this.get(id);
    if (current.status === 'CANCELLED') throw new BadRequestException('La cita está cancelada');
    if (current.paidAt) throw new BadRequestException('Esta cita ya tiene un pago registrado');
    // La condición va en el propio UPDATE: dos cobros a la vez no pueden registrarse los dos.
    const { count } = await this.prisma.appointment.updateMany({
      where: { id, paidAt: null, status: current.status },
      data: {
        paidAmount: p.amount, paymentMethod: p.method, paymentRef: p.ref, paidAt: new Date(),
        status: current.status === 'PENDING' ? 'CONFIRMED' : current.status,
      },
    });
    if (!count) throw new BadRequestException('La cita acaba de cambiar o ya tiene un pago registrado: actualiza la página');
    if (current.status === 'PENDING') this.emit(APPOINTMENT_CHANGED, { appointmentId: id, kind: "confirmed", source: "PANEL" });
    if (p.invoice && canInvoice && userId) {
      await this.invoiceFor(id, userId, p.invoice);
    }
    return this.get(id);
  }

  async update(id: number, input: UpdateAppointment, source: Channel = 'PANEL') {
    const current = await this.get(id);
    const curLima = toLima(current.startsAt);
    const date = input.date ?? curLima.date;
    const time = input.time ?? curLima.time;
    const dentistId = input.dentistId ?? current.dentistId;
    const serviceId = input.serviceId === undefined ? current.serviceId : input.serviceId;
    const moved = input.date || input.time || input.dentistId || input.durationMin || input.serviceId !== undefined;
    if (input.status === 'CANCELLED') return this.cancel(id, {}, undefined, source);

    const updated = await this.prisma.$transaction(async (tx) => {
      let startsAt = current.startsAt;
      let endsAt = current.endsAt;
      if (moved) {
        const keep = (current.endsAt.getTime() - current.startsAt.getTime()) / 60_000;
        const duration = input.durationMin ?? (input.serviceId === undefined ? keep : await this.duration(serviceId ?? undefined));
        startsAt = limaDateTime(date, time);
        endsAt = new Date(startsAt.getTime() + duration * 60_000);
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(${dentistId})`;
        await this.assertWithinSchedule(tx, dentistId, date, time, duration);
        await this.assertFree(tx, dentistId, startsAt, endsAt, id);
      }
      return tx.appointment.update({
        where: { id },
        data: {
          dentistId, serviceId, startsAt, endsAt, notes: input.notes, status: input.status,
          // Al reprogramar se vuelve a recordar y a pedir confirmación; el pedido de cambio queda resuelto.
          ...(moved ? { reminderSentAt: null, patientConfirmedAt: null, changeRequestedAt: null } : {}),
        },
        include: appointmentInclude,
      });
    });

    const startChanged = updated.startsAt.getTime() !== current.startsAt.getTime();
    let kind: string | null = null;
    if (updated.status === 'CANCELLED' && current.status !== 'CANCELLED') kind = 'cancelled';
    else if (startChanged) kind = 'rescheduled';
    else if (updated.status === 'CONFIRMED' && current.status !== 'CONFIRMED') kind = 'confirmed';
    if (kind) this.emit(APPOINTMENT_CHANGED, { appointmentId: id, kind, source });
    return updated;
  }

  /** Próximas citas activas de un paciente (para el bot de WhatsApp). */
  upcomingForPatient(patientId: number) {
    return this.prisma.appointment.findMany({
      where: { patientId, status: { in: ['PENDING', 'CONFIRMED'] }, startsAt: { gte: new Date() } },
      include: appointmentInclude,
      orderBy: { startsAt: 'asc' },
      take: 5,
    });
  }

  private async duration(serviceId?: number, explicit?: number) {
    if (explicit) return explicit;
    if (serviceId) {
      const s = await this.prisma.service.findUnique({ where: { id: serviceId }, select: { durationMin: true } });
      if (!s) throw new BadRequestException('Servicio no encontrado');
      return s.durationMin;
    }
    return (await this.clinic.get()).slotMinutes;
  }

  private async assertFree(tx: Pick<PrismaService, 'appointment'>, dentistId: number, s: Date, e: Date, exceptId?: number) {
    const clash = await tx.appointment.findFirst({
      where: { dentistId, status: { in: ACTIVE }, startsAt: { lt: e }, endsAt: { gt: s }, ...(exceptId ? { id: { not: exceptId } } : {}) },
      select: { id: true },
    });
    if (clash) throw new ConflictException('El odontólogo ya tiene una cita en ese horario');
  }

  private async assertWithinSchedule(tx: Pick<PrismaService, 'staffSchedule'>, dentistId: number, date: string, time: string, duration: number) {
    const weekday = toLima(limaDateTime(date, '12:00')).weekday;
    const blocks = await tx.staffSchedule.findMany({ where: { userId: dentistId, weekday } });
    const t = minutes(time);
    if (!blocks.some((b) => t >= minutes(b.startTime) && t + duration <= minutes(b.endTime))) {
      const ranges = blocks.map((b) => `${b.startTime}–${b.endTime}`).join(' y ');
      throw new BadRequestException(ranges ? `Fuera del horario del odontólogo ese día (${ranges})` : 'El odontólogo no atiende ese día');
    }
  }

  private emit(name: string, payload: AppointmentEvent) {
    this.events.emit(name, payload);
  }
}
