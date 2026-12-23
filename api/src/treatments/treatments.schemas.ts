import { z } from 'zod';

export const treatmentSchema = z.object({
  code: z.string().trim().min(1).max(20).toUpperCase(),
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(1000).optional(),
  durationMin: z.number().int().min(5).max(480).default(30),
  price: z.number().nonnegative().max(100000),
  showOnWeb: z.boolean().default(true),
  active: z.boolean().default(true),
});
export type TreatmentInput = z.infer<typeof treatmentSchema>;
export const updateTreatmentSchema = treatmentSchema.partial();
export type UpdateTreatment = z.infer<typeof updateTreatmentSchema>;
