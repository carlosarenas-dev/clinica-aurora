import { BadRequestException, Controller, Get, Query } from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import { z } from 'zod';
import { RolesPolicy } from '../auth/roles.policy.js';
import { appointmentInclude } from '../appointments/appointments.service.js';
import { dateStr } from '../common/schemas.js';
import { addDays, limaDayRange, toLima } from '../common/time.js';
import { PrismaService } from '../prisma/prisma.service.js';

const rangeSchema = z.object({
  from: dateStr,
  to: dateStr,
  dentistId: z.coerce.number().int().positive().optional(),
});
type Range = z.infer<typeof rangeSchema>;

const STATUSES = ['CONFIRMED', 'PENDING', 'COMPLETED', 'NO_SHOW', 'CANCELLED'] as const;

/** Reportes de gestión (solo administración): citas, ingresos por pagos registrados y pacientes. */
@Controller('reports')
@Can(RolesPolicy, 'reports')
export class ReportsController {
  constructor(private readonly prisma: PrismaService) {}

  private window({ from, to }: Range) {
    if (from > to) throw new BadRequestException('La fecha inicial es posterior a la final');
    const start = limaDayRange(from).start;
    const end = limaDayRange(to).end;
    if (end.getTime() - start.getTime() > 400 * 86_400_000) throw new BadRequestException('El rango máximo es de 400 días');
    return { start, end };
  }

  @Get('summary')
  async summary(@Query({ schema: rangeSchema }) q: Range) {
    const { start, end } = this.window(q);
    const where = { startsAt: { gte: start, lt: end }, ...(q.dentistId ? { dentistId: q.dentistId } : {}) };

    const [appts, dentists, services, newPatients, totalPatients] = await Promise.all([
      this.prisma.appointment.findMany({
        where,
        select: {
          startsAt: true, status: true, source: true, dentistId: true, serviceId: true, patientId: true,
          paidAmount: true, paymentMethod: true, paidAt: true, refundedAt: true,
        },
      }),
      this.prisma.user.findMany({ where: { role: 'DENTIST' }, select: { id: true, firstName: true, lastName: true, color: true } }),
      this.prisma.service.findMany({ select: { id: true, name: true } }),
      this.prisma.patient.count({ where: { createdAt: { gte: start, lt: end } } }),
      this.prisma.patient.count(),
    ]);

    // Serie diaria: citas por estado e ingresos (pagos registrados ese día de la cita).
    const days: string[] = [];
    for (let d = q.from; d <= q.to; d = addDays(d, 1)) days.push(d);
    const perDay = new Map(days.map((d) => [d, { date: d, total: 0, income: 0, ...Object.fromEntries(STATUSES.map((s) => [s, 0])) } as Record<string, number | string>]));

    const byStatus = Object.fromEntries(STATUSES.map((s) => [s, 0])) as Record<string, number>;
    const byDentist = new Map<number, { count: number; completed: number; income: number }>();
    const byService = new Map<number, { count: number; income: number }>();
    const bySource: Record<string, number> = { PANEL: 0, WHATSAPP: 0, WEB: 0 };
    const byMethod: Record<string, { count: number; amount: number }> = {};
    const byWeekdayHour = new Map<string, number>();
    const patients = new Set<number>();
    let income = 0;

    for (const a of appts) {
      const t = toLima(a.startsAt);
      const day = perDay.get(t.date);
      byStatus[a.status]++;
      bySource[a.source] = (bySource[a.source] ?? 0) + 1;
      if (a.status !== 'CANCELLED') patients.add(a.patientId);
      const paid = a.paidAt && !a.refundedAt ? Number(a.paidAmount ?? 0) : 0;
      income += paid;
      if (day) {
        day[a.status] = (day[a.status] as number) + 1;
        day.total = (day.total as number) + 1;
        day.income = (day.income as number) + paid;
      }
      const d = byDentist.get(a.dentistId) ?? { count: 0, completed: 0, income: 0 };
      if (a.status !== 'CANCELLED') d.count++;
      if (a.status === 'COMPLETED') d.completed++;
      d.income += paid;
      byDentist.set(a.dentistId, d);
      if (a.serviceId && a.status !== 'CANCELLED') {
        const s = byService.get(a.serviceId) ?? { count: 0, income: 0 };
        s.count++;
        s.income += paid;
        byService.set(a.serviceId, s);
      }
      if (paid && a.paymentMethod) {
        const m = (byMethod[a.paymentMethod] ??= { count: 0, amount: 0 });
        m.count++;
        m.amount += paid;
      }
      if (a.status !== 'CANCELLED') {
        const key = `${t.weekday}-${t.time.slice(0, 2)}`;
        byWeekdayHour.set(key, (byWeekdayHour.get(key) ?? 0) + 1);
      }
    }

    const paidCount = appts.filter((a) => a.paidAt && !a.refundedAt).length;
    const attended = byStatus.COMPLETED;
    const noShow = byStatus.NO_SHOW;
    return {
      range: { from: q.from, to: q.to },
      totals: {
        appointments: appts.length,
        active: appts.length - byStatus.CANCELLED,
        attended,
        noShowRate: attended + noShow ? noShow / (attended + noShow) : 0,
        cancelRate: appts.length ? byStatus.CANCELLED / appts.length : 0,
        income,
        avgTicket: paidCount ? income / paidCount : 0,
        patientsSeen: patients.size,
        newPatients,
        totalPatients,
        unpaid: appts.filter((a) => !a.paidAt && (a.status === 'PENDING' || a.status === 'CONFIRMED')).length,
      },
      byStatus,
      bySource,
      byMethod,
      daily: [...perDay.values()],
      byDentist: dentists.map((d) => ({ ...d, ...(byDentist.get(d.id) ?? { count: 0, completed: 0, income: 0 }) })),
      byService: services
        .map((s) => ({ ...s, ...(byService.get(s.id) ?? { count: 0, income: 0 }) }))
        .filter((s) => s.count)
        .sort((a, b) => b.count - a.count),
      heat: [...byWeekdayHour.entries()].map(([k, count]) => ({ weekday: Number(k.split('-')[0]), hour: Number(k.split('-')[1]), count })),
    };
  }

  /** Detalle de citas del rango, para la tabla y la exportación a CSV. */
  @Get('appointments')
  detail(@Query({ schema: rangeSchema }) q: Range) {
    const { start, end } = this.window(q);
    return this.prisma.appointment.findMany({
      where: { startsAt: { gte: start, lt: end }, ...(q.dentistId ? { dentistId: q.dentistId } : {}) },
      include: appointmentInclude,
      orderBy: { startsAt: 'asc' },
      take: 5000,
    });
  }
}
