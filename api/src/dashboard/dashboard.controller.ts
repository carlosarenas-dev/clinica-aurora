import { Controller, Get, Param, Patch, Query } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { RolesPolicy } from '../auth/roles.policy.js';
import type { SessionUser } from '../auth/auth.types.js';
import { appointmentInclude } from '../appointments/appointments.service.js';
import { idParam } from '../common/schemas.js';
import { addDays, limaDayRange, todayLima } from '../common/time.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Controller('dashboard')
export class DashboardController {
  constructor(private readonly prisma: PrismaService) {}

  /** Resumen del día. Un odontólogo solo ve sus propias citas. */
  @Get()
  @Can(RolesPolicy, 'staff')
  async summary(@CurrentUser() user: SessionUser) {
    const today = todayLima();
    const { start, end } = limaDayRange(today);
    const weekEnd = limaDayRange(addDays(today, 7)).end;
    const monthStart = limaDayRange(`${today.slice(0, 7)}-01`).start;
    // Ingresos = lo cobrado: pagos de citas (sin los devueltos) + ventas de Caja que no salen de una cita.
    // Así hay una sola cifra, la misma que en Reportes, tenga o no comprobante.
    const billed = { status: { in: ['ACCEPTED', 'OBSERVED', 'PENDING'] as ('ACCEPTED' | 'OBSERVED' | 'PENDING')[] }, type: { not: 'NOTA_CREDITO' as const }, appointmentId: null };
    const cashed = (from: Date) => Promise.all([
      this.prisma.appointment.aggregate({ _sum: { paidAmount: true }, where: { paidAt: { gte: from, lt: end }, refundedAt: null } }),
      this.prisma.invoice.aggregate({ _sum: { total: true }, where: { ...billed, issuedAt: { gte: from, lt: end } } }),
    ]).then(([a, i]) => ({ _sum: { total: Number(a._sum.paidAmount ?? 0) + Number(i._sum.total ?? 0) } }));
    const mine = user.role === 'DENTIST' ? { dentistId: user.id } : {};
    const has = (p: string) => user.role === 'ADMIN' || user.perms.includes(p as never);
    const front = has('agenda.book') || has('billing');

    const [appointments, upcoming, todayIncome, monthIncome, newPatients, pending, unpaid, unreadChats, invoiceIssues, unreadMessages, myPatients] = await Promise.all([
      this.prisma.appointment.findMany({
        where: { ...mine, startsAt: { gte: start, lt: end }, status: { not: 'CANCELLED' } },
        include: appointmentInclude,
        orderBy: { startsAt: 'asc' },
      }),
      this.prisma.appointment.findMany({
        where: { ...mine, startsAt: { gte: end, lt: weekEnd }, status: { in: ['PENDING', 'CONFIRMED'] } },
        include: appointmentInclude,
        orderBy: { startsAt: 'asc' },
        take: 40,
      }),
      cashed(start),
      cashed(monthStart),
      this.prisma.patient.count({ where: { createdAt: { gte: monthStart } } }),
      this.prisma.appointment.count({ where: { ...mine, status: 'PENDING', startsAt: { gte: new Date() } } }),
      front
        ? this.prisma.appointment.findMany({
            where: { status: { in: ['PENDING', 'CONFIRMED'] }, paidAt: null, startsAt: { gte: new Date() } },
            include: appointmentInclude,
            orderBy: { startsAt: 'asc' },
            take: 20,
          })
        : [],
      has('chat') ? this.prisma.waConversation.aggregate({ _sum: { unread: true } }) : { _sum: { unread: 0 } },
      has('billing') ? this.prisma.invoice.count({ where: { status: { in: ['REJECTED', 'ERROR'] } } }) : 0,
      has('messages') ? this.prisma.contactMessage.count({ where: { readAt: null } }) : 0,
      user.role === 'DENTIST' ? this.prisma.patient.count({ where: { appointments: { some: { dentistId: user.id } } } }) : 0,
    ]);

    return {
      today,
      appointments,
      upcoming,
      todayIncome: has('billing') ? (todayIncome._sum.total ?? 0) : null,
      monthIncome: has('billing') ? (monthIncome._sum.total ?? 0) : null,
      newPatients,
      pendingConfirmations: pending,
      unpaid,
      unreadChats: unreadChats._sum.unread ?? 0,
      invoiceIssues,
      unreadMessages,
      myPatients,
      todo: await this.todo(has),
    };
  }

  /**
   * Bandeja de recepción: todo lo que espera a alguien, en un solo lugar.
   * Controles pedidos por odontólogos, pedidos de cambio por WhatsApp, cobros sin comprobante y mensajes de la web.
   */
  private async todo(has: (p: string) => boolean) {
    const book = has('agenda.book');
    const [followUps, changes, noInvoice, messages] = await Promise.all([
      book
        ? this.prisma.followUp.findMany({
            where: { doneAt: null },
            include: {
              patient: { select: { id: true, firstName: true, lastName: true, phone: true, photo: true, docNumber: true, docType: true } },
              dentist: { select: { id: true, firstName: true, lastName: true, color: true } },
              service: { select: { id: true, name: true } },
            },
            orderBy: { dueDate: 'asc' },
            take: 20,
          })
        : [],
      book
        ? this.prisma.appointment.findMany({ where: { changeRequestedAt: { not: null }, status: { in: ['PENDING', 'CONFIRMED'] } }, include: appointmentInclude, orderBy: { startsAt: 'asc' }, take: 20 })
        : [],
      has('billing')
        ? this.prisma.appointment.findMany({
            where: { paidAt: { not: null }, refundedAt: null, status: { not: 'CANCELLED' }, invoices: { none: { type: { not: 'NOTA_CREDITO' }, status: { notIn: ['VOIDED', 'REJECTED'] } } } },
            include: appointmentInclude,
            orderBy: { paidAt: 'desc' },
            take: 20,
          })
        : [],
      has('messages') ? this.prisma.contactMessage.findMany({ where: { readAt: null }, orderBy: { createdAt: 'desc' }, take: 20 }) : [],
    ]);
    return { followUps, changes, noInvoice, messages };
  }

  /** Mensajes del formulario de contacto de la web, con contadores para la bandeja. */
  @Get('messages')
  @Can(RolesPolicy, 'messages')
  async messages(@Query('estado') estado?: string) {
    const where = estado === 'pendientes' ? { readAt: null } : estado === 'atendidos' ? { readAt: { not: null } } : {};
    const [items, total, pending, claims] = await Promise.all([
      this.prisma.contactMessage.findMany({ where, orderBy: { createdAt: 'desc' }, take: 100 }),
      this.prisma.contactMessage.count(),
      this.prisma.contactMessage.count({ where: { readAt: null } }),
      this.prisma.contactMessage.count({ where: { topic: 'reclamo', readAt: null } }),
    ]);
    return { items, counts: { total, pending, done: total - pending, claims } };
  }

  @Patch('messages/:id/read')
  @Can(RolesPolicy, 'messages')
  read(@Param('id', { schema: idParam }) id: number) {
    return this.prisma.contactMessage.update({ where: { id }, data: { readAt: new Date() } });
  }

  @Patch('messages/:id/unread')
  @Can(RolesPolicy, 'messages')
  unread(@Param('id', { schema: idParam }) id: number) {
    return this.prisma.contactMessage.update({ where: { id }, data: { readAt: null } });
  }
}
