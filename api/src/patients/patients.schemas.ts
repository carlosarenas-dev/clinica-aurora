import { z } from 'zod';
import { dateStr, phoneStr } from '../common/schemas.js';

export const docTypeEnum = z.enum(['DNI', 'CE', 'RUC', 'PASSPORT']);

const patientFields = z.object({
    docType: docTypeEnum.default('DNI'),
    docNumber: z.string().trim().min(4).max(20),
    firstName: z.string().trim().min(1).max(80),
    lastName: z.string().trim().min(1).max(80),
    birthDate: dateStr.optional(),
    sex: z.enum(['F', 'M', 'X']).optional(),
    phone: phoneStr.optional(),
    email: z.email().trim().toLowerCase().optional(),
    address: z.string().trim().max(200).optional(),
    allergies: z.string().trim().max(1000).optional(),
    medicalNotes: z.string().trim().max(4000).optional(),
});

export const patientSchema = patientFields.refine((p) => p.docType !== 'DNI' || /^\d{8}$/.test(p.docNumber), { message: 'El DNI tiene 8 dígitos', path: ['docNumber'] });
export type PatientInput = z.infer<typeof patientSchema>;

export const updatePatientSchema = patientFields.omit({ docType: true }).partial().extend({ docType: docTypeEnum.optional() });
export type UpdatePatient = z.infer<typeof updatePatientSchema>;

export const clinicalNoteSchema = z.object({
  title: z.string().trim().min(1).max(150),
  body: z.string().trim().min(1).max(10000),
  teeth: z.string().trim().max(100).optional(),
});
export type ClinicalNoteInput = z.infer<typeof clinicalNoteSchema>;

const toothNumber = z.number().int().refine(
  (n) => (n >= 11 && n <= 48 && n % 10 >= 1 && n % 10 <= 8) || (n >= 51 && n <= 85 && n % 10 >= 1 && n % 10 <= 5),
  'Pieza FDI inválida',
);

export const toothSchema = z.object({
  tooth: toothNumber,
  surface: z.enum(['O', 'M', 'D', 'V', 'L']).nullable().default(null),
  condition: z.string().trim().min(1).max(40), // 'sano' borra el registro
  notes: z.string().trim().max(500).optional(),
});
export type ToothInput = z.infer<typeof toothSchema>;
