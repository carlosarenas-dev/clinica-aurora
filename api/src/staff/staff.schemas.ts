import { z } from 'zod';
import { timeStr } from '../common/schemas.js';

const scheduleSchema = z.object({
  weekday: z.number().int().min(0).max(6),
  startTime: timeStr,
  endTime: timeStr,
}).refine((s) => s.startTime < s.endTime, 'La hora de inicio debe ser menor que la de fin');

export const createStaffSchema = z.object({
  email: z.email().trim().toLowerCase(),
  password: z.string().min(8, 'Mínimo 8 caracteres').max(200),
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  docNumber: z.string().trim().max(20).optional(),
  phone: z.string().trim().max(20).optional(),
  role: z.enum(['ADMIN', 'DENTIST', 'RECEPTION', 'ASSISTANT']),
  specialty: z.string().trim().max(80).optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  schedules: z.array(scheduleSchema).optional(),
});
export type CreateStaff = z.infer<typeof createStaffSchema>;

export const updateStaffSchema = createStaffSchema
  .omit({ password: true })
  .partial()
  .extend({
    password: z.string().min(8).max(200).optional(),
    active: z.boolean().optional(),
  });
export type UpdateStaff = z.infer<typeof updateStaffSchema>;
