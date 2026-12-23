import { z } from 'zod';

const itemSchema = z.object({
  serviceId: z.number().int().positive().optional(),
  description: z.string().trim().min(1).max(250),
  quantity: z.number().positive().max(9999),
  unitPrice: z.number().positive().max(100000), // con IGV
});

export const createInvoiceSchema = z
  .object({
    type: z.enum(['FACTURA', 'BOLETA']),
    patientId: z.number().int().positive().optional(),
    appointmentId: z.number().int().positive().optional(),
    customer: z.object({
      docType: z.enum(['DNI', 'CE', 'RUC', 'PASSPORT', 'NONE']),
      doc: z.string().trim().min(1).max(20),
      name: z.string().trim().min(1).max(200),
      address: z.string().trim().max(200).optional(),
    }),
    items: z.array(itemSchema).min(1).max(50),
    paymentMethod: z.enum(['CASH', 'CARD', 'TRANSFER', 'YAPE', 'PLIN']).default('CASH'),
  })
  .refine((v) => v.type !== 'FACTURA' || (v.customer.docType === 'RUC' && /^(10|15|17|20)\d{9}$/.test(v.customer.doc)), {
    message: 'La factura requiere un RUC válido', path: ['customer', 'doc'],
  })
  .refine((v) => v.customer.docType !== 'DNI' || /^\d{8}$/.test(v.customer.doc), { message: 'DNI de 8 dígitos', path: ['customer', 'doc'] });
export type CreateInvoice = z.infer<typeof createInvoiceSchema>;

export const voidSchema = z.object({ reason: z.string().trim().min(3).max(200).default('ANULACION DE LA OPERACION') });
export type VoidInvoice = z.infer<typeof voidSchema>;

export const listInvoicesQuery = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  type: z.enum(['FACTURA', 'BOLETA', 'NOTA_CREDITO']).optional(),
  status: z.enum(['DRAFT', 'PENDING', 'ACCEPTED', 'OBSERVED', 'REJECTED', 'ERROR', 'VOIDED']).optional(),
  q: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
});
export type ListInvoices = z.infer<typeof listInvoicesQuery>;
