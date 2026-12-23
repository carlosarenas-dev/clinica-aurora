import { Body, Controller, ForbiddenException, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { RolesPolicy } from '../auth/roles.policy.js';
import type { SessionUser } from '../auth/auth.types.js';
import { dateStr, idParam } from '../common/schemas.js';
import {
  availabilityQuery, cancelSchema, createAppointmentSchema, finishSchema, invoiceOptSchema, paymentSchema, type PaymentInput, rangeQuery, updateAppointmentSchema,
  type AvailabilityQuery, type CancelInput, type CreateAppointment, type FinishInput, type InvoiceOpt, type RangeQuery, type UpdateAppointment,
} from './appointments.schemas.js';
import { AppointmentsService } from './appointments.service.js';
import { z } from 'zod';

const dayPlanQuery = z.object({
  date: dateStr,
  dentistId: z.coerce.number().int().positive(),
  serviceId: z.coerce.number().int().positive().optional(),
  except: z.coerce.number().int().positive().optional(),
});

@Controller('appointments')
@Can(RolesPolicy, 'agenda')
export class AppointmentsController {
  constructor(private readonly appointments: AppointmentsService) {}

  @Get()
  list(@Query({ schema: rangeQuery }) q: RangeQuery) {
    return this.appointments.list(q);
  }

  @Get('availability')
  availability(@Query({ schema: availabilityQuery }) q: AvailabilityQuery) {
    return this.appointments.availability(q);
  }

  @Get('day-plan')
  dayPlan(@Query({ schema: dayPlanQuery }) q: { date: string; dentistId: number; serviceId?: number; except?: number }) {
    return this.appointments.dayPlan(q.date, q.dentistId, q.serviceId, q.except);
  }

  @Get(':id')
  get(@Param('id', { schema: idParam }) id: number) {
    return this.appointments.get(id);
  }

  @Post()
  @Can(RolesPolicy, 'book')
  create(@Body({ schema: createAppointmentSchema }) body: CreateAppointment, @CurrentUser() user: SessionUser) {
    return this.appointments.create(body, 'PANEL', user.id, canBill(user));
  }

  @Patch(':id')
  async update(
    @Param('id', { schema: idParam }) id: number,
    @Body({ schema: updateAppointmentSchema }) body: UpdateAppointment,
    @CurrentUser() user: SessionUser,
  ) {
    // Sin permiso para agendar, el odontólogo solo cierra sus propias citas (atendida / no vino) y deja notas.
    if (user.role !== 'ADMIN' && !user.perms.includes('agenda.book')) {
      const { status, notes: _notes, ...rest } = body;
      const appt = await this.appointments.get(id);
      const closing = status === undefined || status === 'COMPLETED' || status === 'NO_SHOW';
      if (Object.values(rest).some((v) => v !== undefined) || !closing || appt.dentistId !== user.id) {
        throw new ForbiddenException('Agendar o reprogramar citas lo hace recepción');
      }
    }
    return this.appointments.update(id, body);
  }

  /** Recepción registra el pago (Yape, Plin, efectivo…) y la cita queda confirmada. */
  @Post(':id/payment')
  @Can(RolesPolicy, 'book')
  pay(@Param('id', { schema: idParam }) id: number, @Body({ schema: paymentSchema }) body: PaymentInput, @CurrentUser() user: SessionUser) {
    return this.appointments.pay(id, body, user.id, canBill(user));
  }

  /** Comprobante de una cita ya pagada (cobros que quedaron sin boleta). */
  @Post(':id/invoice')
  @Can(RolesPolicy, 'billing')
  invoice(@Param('id', { schema: idParam }) id: number, @Body({ schema: invoiceOptSchema }) body: InvoiceOpt, @CurrentUser() user: SessionUser) {
    return this.appointments.invoiceFor(id, user.id, body);
  }

  /** Cancelar. Si estaba pagada, `refund` decide si se devuelve (y se anula la boleta) o se retiene. */
  @Post(':id/cancel')
  @Can(RolesPolicy, 'book')
  cancel(@Param('id', { schema: idParam }) id: number, @Body({ schema: cancelSchema }) body: CancelInput, @CurrentUser() user: SessionUser) {
    return this.appointments.cancel(id, body, user.id);
  }

  /** El odontólogo termina su consulta: atendida + nota clínica + control (opcional). */
  @Post(':id/finish')
  @Can(RolesPolicy, 'clinical')
  async finish(@Param('id', { schema: idParam }) id: number, @Body({ schema: finishSchema }) body: FinishInput, @CurrentUser() user: SessionUser) {
    const a = await this.appointments.get(id);
    if (user.role !== 'ADMIN' && a.dentistId !== user.id) throw new ForbiddenException('Solo el odontólogo de la cita la termina');
    return this.appointments.finish(id, user.id, body);
  }

  /** Marca (o quita) la llegada del paciente a la clínica. */
  @Post(':id/arrive')
  arrive(@Param('id', { schema: idParam }) id: number, @Body({ schema: z.object({ undo: z.boolean().optional() }) }) body: { undo?: boolean }) {
    return this.appointments.arrive(id, body.undo);
  }
}

const canBill = (u: SessionUser) => u.role === 'ADMIN' || u.perms.includes('billing');

/** Controles pedidos por los odontólogos, pendientes de agendar. */
@Controller('follow-ups')
@Can(RolesPolicy, 'book')
export class FollowUpsController {
  constructor(private readonly appointments: AppointmentsService) {}

  @Get()
  list() {
    return this.appointments.openFollowUps();
  }

  /** Descartar (el paciente no quiere el control, ya se agendó por otro lado…). */
  @Post(':id/dismiss')
  dismiss(@Param('id', { schema: idParam }) id: number) {
    return this.appointments.dismissFollowUp(id);
  }
}
