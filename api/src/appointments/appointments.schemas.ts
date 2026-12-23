import { z } from 'zod';
import { dateStr, timeStr } from '../common/schemas.js';

/** Comprobante que se emite junto con el pago. Por defecto boleta con el documento del paciente. */
export const invoiceOptSchema = z.object({
  type: z.enum(['BOLETA', 'FACTURA']).default('BOLETA'),
  ruc: z.string().regex(/^(10|15|17|20)\d{9}$/, 'RUC inválido').optional(),
  name: z.string().trim().min(1).max(200).optional(),
  address: z.string().trim().max(200).optional(),
}).refine((v) => v.type === 'BOLETA' || (v.ruc && v.name), { message: 'La factura necesita RUC y razón social', path: ['ruc'] });
export type InvoiceOpt = z.infer<typeof invoiceOptSchema>;

export const paymentSchema = z.object({
  amount: z.number().positive().max(100_000),
  method: z.enum(['CASH', 'CARD', 'TRANSFER', 'YAPE', 'PLIN']),
  ref: z.string().trim().max(60).optional(),
  /** Si viene, se emite el comprobante en el mismo paso (todo cobro lleva comprobante). */
  invoice: invoiceOptSchema.optional(),
});
export type PaymentInput = z.infer<typeof paymentSchema>;

export const createAppointmentSchema = z.object({
  patientId: z.number().int().positive(),
  dentistId: z.number().int().positive(),
  serviceId: z.number().int().positive().optional(),
  date: dateStr,
  time: timeStr,
  durationMin: z.number().int().min(5).max(480).optional(),
  notes: z.string().trim().max(1000).optional(),
  /** Con pago registrado la cita queda confirmada; sin pago queda pendiente. */
  payment: paymentSchema.optional(),
  /** Control pedido por el odontólogo que se está agendando. */
  followUpId: z.number().int().positive().optional(),
  /** Mensaje del formulario web del que sale la cita (queda atendido). */
  messageId: z.number().int().positive().optional(),
});
export type CreateAppointment = z.infer<typeof createAppointmentSchema>;

export const updateAppointmentSchema = z.object({
  dentistId: z.number().int().positive().optional(),
  serviceId: z.number().int().positive().nullable().optional(),
  date: dateStr.optional(),
  time: timeStr.optional(),
  durationMin: z.number().int().min(5).max(480).optional(),
  status: z.enum(['PENDING', 'CONFIRMED', 'CANCELLED', 'COMPLETED', 'NO_SHOW']).optional(),
  notes: z.string().trim().max(1000).optional(),
});
export type UpdateAppointment = z.infer<typeof updateAppointmentSchema>;

export const rangeQuery = z.object({
  from: dateStr,
  to: dateStr,
  dentistId: z.coerce.number().int().positive().optional(),
});
export type RangeQuery = z.infer<typeof rangeQuery>;

export const availabilityQuery = z.object({
  date: dateStr,
  serviceId: z.coerce.number().int().positive().optional(),
  dentistId: z.coerce.number().int().positive().optional(),
});
export type AvailabilityQuery = z.infer<typeof availabilityQuery>;

export const cancelSchema = z.object({
  /** Solo para citas pagadas: true devuelve el dinero (y anula la boleta); false lo retiene. */
  refund: z.boolean().optional(),
});
export type CancelInput = z.infer<typeof cancelSchema>;

export const finishSchema = z.object({
  note: z.string().trim().max(4000).optional(),
  teeth: z.string().trim().max(60).optional(),
  /** Próximo control: en cuántas semanas y para qué servicio. Recepción lo agenda. */
  followUp: z.object({
    weeks: z.number().int().min(1).max(52),
    serviceId: z.number().int().positive().optional(),
    note: z.string().trim().max(300).optional(),
  }).optional(),
});
export type FinishInput = z.infer<typeof finishSchema>;
