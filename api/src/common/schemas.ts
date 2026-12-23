import { z } from 'zod';

export const idParam = z.coerce.number().int().positive();
export const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha YYYY-MM-DD');
export const timeStr = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Hora HH:mm');
/** Celular peruano o internacional; se guarda sin "+" (formato wa_id). */
export const phoneStr = z
  .string()
  .trim()
  .transform((v) => v.replace(/[^\d]/g, ''))
  .transform((v) => (v.length === 9 && v.startsWith('9') ? `51${v}` : v))
  .pipe(z.string().regex(/^\d{10,15}$/, 'Teléfono inválido'));
export const optionalText = z.string().trim().max(2000).optional();
