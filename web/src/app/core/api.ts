import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom, type Observable } from 'rxjs';

export interface Service { id: number; code?: string; name: string; description?: string | null; durationMin: number; price: string; showOnWeb?: boolean; active?: boolean }
export interface Dentist { id: number; firstName: string; lastName: string; specialty?: string | null; color: string; license?: string | null; bio?: string | null }
export interface Slot { time: string; dentistId: number }
export interface ClinicPublic { name: string; legalName: string; ruc: string; address: string; district: string; phone: string; email: string; openingHour: string; closingHour: string }
export interface Clinic { tradeName: string; legalName: string; ruc: string; address: string; ubigeo: string; district: string; province: string; department: string; phone: string | null; email: string | null; openingHour: string; closingHour: string; slotMinutes: number }
export type PayMethod = 'CASH' | 'CARD' | 'TRANSFER' | 'YAPE' | 'PLIN';
export type ApptStatus = 'PENDING' | 'CONFIRMED' | 'CANCELLED' | 'COMPLETED' | 'NO_SHOW';
export interface Appointment {
  id: number; startsAt: string; endsAt: string; status: ApptStatus; source: 'WEB' | 'WHATSAPP' | 'PANEL'; notes: string | null;
  paidAmount?: string | null; paymentMethod?: PayMethod | null; paymentRef?: string | null; paidAt?: string | null;
  refundedAt?: string | null; patientConfirmedAt?: string | null; changeRequestedAt?: string | null; arrivedAt?: string | null;
  invoices?: { id: number; series: string; number: number; type: string; status: InvoiceStatus }[];
  patient: { id: number; firstName: string; lastName: string; phone: string | null; docNumber: string; photo?: string | null };
  dentist: { id: number; firstName: string; lastName: string; color: string };
  service: { id: number; name: string; price: string; durationMin: number } | null;
}
export interface PatientRow { id: number; docType: string; docNumber: string; firstName: string; lastName: string; phone: string | null; email: string | null; birthDate: string | null; sex?: 'F' | 'M' | 'X' | null; allergies?: string | null; hasPhoto?: boolean; photo?: string | null; visits?: number; lastVisit?: string | null; nextVisit?: string | null }
export interface Patient extends PatientRow {
  sex: 'F' | 'M' | 'X' | null; address: string | null; allergies: string | null; medicalNotes: string | null; createdAt: string;
  appointments: (Omit<Appointment, 'patient' | 'dentist' | 'service'> & { service: { name: string; price: string } | null; dentist: { id: number; firstName: string; lastName: string; color: string } })[];
  _count?: { files: number; clinicalNotes: number };
  invoices: { id: number; type: string; series: string; number: number; issuedAt: string; total: string; status: InvoiceStatus }[];
}
export interface ClinicalNote { id: number; date: string; title: string; body: string; teeth: string | null; author: { firstName: string; lastName: string } }
export interface ToothRecord { id: number; tooth: number; surface: string | null; condition: string; notes: string | null }
export interface Staff { id: number; email: string; firstName: string; lastName: string; docNumber: string | null; phone: string | null; role: string; specialty: string | null; color: string; active: boolean; schedules: { weekday: number; startTime: string; endTime: string }[] }
export type InvoiceStatus = 'DRAFT' | 'PENDING' | 'ACCEPTED' | 'OBSERVED' | 'REJECTED' | 'ERROR' | 'VOIDED';
export interface InvoiceRow { id: number; type: 'FACTURA' | 'BOLETA' | 'NOTA_CREDITO'; series: string; number: number; issuedAt: string; customerDoc: string; customerName: string; total: string; status: InvoiceStatus; sunatCode: string | null; sunatMessage: string | null; paymentMethod: string }
export interface Invoice extends InvoiceRow {
  customerDocType: string; customerAddress: string | null; subtotal: string; igv: string; digestValue: string | null; qr: string; currency: string;
  items: { id: number; description: string; quantity: string; unitPrice: string; unitValue: string; lineValue: string; igv: string; code: string | null }[];
  refInvoice: { series: string; number: number; type: string } | null; creditNotes: { id: number; series: string; number: number; status: string }[];
  issuedBy: { firstName: string; lastName: string }; clinic: Clinic; creditReason: string | null;
}
export interface Dashboard { today: string; appointments: Appointment[]; todayIncome: string | number; monthIncome: string | number; newPatients: number; pendingConfirmations: number; unreadChats: number; invoiceIssues: number; upcoming: Appointment[]; unpaid: Appointment[]; unreadMessages: number; myPatients: number; todo: Todo }
export interface FollowUp { id: number; dueDate: string; note: string | null; patient: { id: number; firstName: string; lastName: string; phone: string | null; photo?: string | null; docNumber: string; docType: string }; dentist: { id: number; firstName: string; lastName: string; color: string }; service: { id: number; name: string } | null }
export interface Todo { followUps: FollowUp[]; changes: Appointment[]; noInvoice: Appointment[]; messages: ContactMessage[] }
export interface ContactMessage { id: number; name: string; phone: string | null; email: string | null; topic: string; body: string; readAt: string | null; createdAt: string }
export interface Conversation { id: number; phone: string; name: string | null; status: 'BOT' | 'OPEN' | 'CLOSED'; unread: number; lastMessageAt: string; patient: { id: number; firstName: string; lastName: string } | null; assignedTo: { id: number; firstName: string } | null; messages: { body: string; direction: 'IN' | 'OUT'; createdAt: string }[] }
export interface ChatMessage { id: number; direction: 'IN' | 'OUT'; type: string; body: string; status: string | null; error: string | null; createdAt: string; sentBy: { firstName: string; lastName: string } | null }

@Injectable({ providedIn: 'root' })
export class Api {
  private readonly http = inject(HttpClient);

  get<T>(url: string, params?: Record<string, string | number | boolean | undefined | null>) {
    const clean: Record<string, string> = {};
    for (const [k, v] of Object.entries(params ?? {})) if (v !== undefined && v !== null && v !== '') clean[k] = String(v);
    return firstValueFrom(this.http.get<T>(`/api/${url}`, { params: clean }));
  }
  post<T>(url: string, body: unknown = {}) {
    return firstValueFrom(this.http.post<T>(`/api/${url}`, body));
  }
  patch<T>(url: string, body: unknown) {
    return firstValueFrom(this.http.patch<T>(`/api/${url}`, body));
  }
  put<T>(url: string, body: unknown) {
    return firstValueFrom(this.http.put<T>(`/api/${url}`, body));
  }
  delete<T>(url: string) {
    return firstValueFrom(this.http.delete<T>(`/api/${url}`));
  }
  blob(url: string): Observable<Blob> {
    return this.http.get(`/api/${url}`, { responseType: 'blob' });
  }
}
export interface PatientFile { id: number; patientId: number; category: 'RADIOGRAFIA' | 'FOTO' | 'DOCUMENTO' | 'CONSENTIMIENTO' | 'OTRO'; name: string; mime: string; size: number; note: string | null; createdAt: string; uploadedBy: { firstName: string; lastName: string } | null }
export interface DayPlan { duration: number; blocks: { start: string; end: string }[]; busy: { start: string; end: string }[]; free: string[] }
export interface MessagesPage { items: ContactMessage[]; counts: { total: number; pending: number; done: number; claims: number } }
export interface Report {
  range: { from: string; to: string };
  totals: { appointments: number; active: number; attended: number; noShowRate: number; cancelRate: number; income: number; avgTicket: number; patientsSeen: number; newPatients: number; totalPatients: number; unpaid: number };
  byStatus: Record<ApptStatus, number>;
  bySource: Record<string, number>;
  byMethod: Record<string, { count: number; amount: number }>;
  daily: ({ date: string; total: number; income: number } & Record<ApptStatus, number>)[];
  byDentist: { id: number; firstName: string; lastName: string; color: string; count: number; completed: number; income: number }[];
  byService: { id: number; name: string; count: number; income: number }[];
  heat: { weekday: number; hour: number; count: number }[];
}
