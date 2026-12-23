import type { ApptStatus, InvoiceStatus } from '../core/api';

export const APPT: Record<ApptStatus, { label: string; tone: string }> = {
  PENDING: { label: 'Pago pendiente', tone: 'warn' },
  CONFIRMED: { label: 'Confirmada', tone: 'ok' },
  COMPLETED: { label: 'Atendida', tone: '' },
  CANCELLED: { label: 'Cancelada', tone: 'bad' },
  NO_SHOW: { label: 'No asistió', tone: 'bad' },
};
export const SOURCE: Record<string, string> = { WEB: 'Web', WHATSAPP: 'WhatsApp', PANEL: 'Recepción' };
export const INVOICE: Record<InvoiceStatus, { label: string; tone: string }> = {
  DRAFT: { label: 'Sin enviar', tone: 'warn' },
  PENDING: { label: 'Pendiente', tone: 'warn' },
  ACCEPTED: { label: 'Aceptado SUNAT', tone: 'ok' },
  OBSERVED: { label: 'Aceptado con obs.', tone: 'ok' },
  REJECTED: { label: 'Rechazado', tone: 'bad' },
  ERROR: { label: 'Error de envío', tone: 'bad' },
  VOIDED: { label: 'Anulado', tone: '' },
};
export const INVOICE_TYPE: Record<string, string> = { FACTURA: 'Factura', BOLETA: 'Boleta', NOTA_CREDITO: 'Nota de crédito' };
export const PAY: Record<string, string> = { CASH: 'Efectivo', CARD: 'Tarjeta', TRANSFER: 'Transferencia', YAPE: 'Yape', PLIN: 'Plin' };

/** Colores de gráfico por estado (paleta validada para daltonismo, en este orden) e icono que acompaña a cada estado. */
export const APPT_ORDER: ApptStatus[] = ['CONFIRMED', 'PENDING', 'COMPLETED', 'NO_SHOW', 'CANCELLED'];
export const APPT_COLOR: Record<ApptStatus, string> = { CONFIRMED: '#257de0', PENDING: '#f2a600', COMPLETED: '#008a17', NO_SHOW: '#6a4ce2', CANCELLED: '#ec4647' };
export const APPT_INK: Record<ApptStatus, string> = { CONFIRMED: '#fff', PENDING: '#0b0b0b', COMPLETED: '#fff', NO_SHOW: '#fff', CANCELLED: '#fff' };
export const APPT_ICON: Record<ApptStatus, string> = { CONFIRMED: 'cal-check', PENDING: 'wallet', COMPLETED: 'ok', NO_SHOW: 'alert', CANCELLED: 'x-circle' };
export const FILE_CAT: Record<string, string> = { RADIOGRAFIA: 'Radiografía', FOTO: 'Foto clínica', DOCUMENTO: 'Documento', CONSENTIMIENTO: 'Consentimiento', OTRO: 'Otro' };
