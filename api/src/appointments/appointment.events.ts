export const APPOINTMENT_CREATED = 'appointment.created';
export const APPOINTMENT_CHANGED = 'appointment.changed';

export interface AppointmentEvent {
  appointmentId: number;
  /** 'created' | 'rescheduled' | 'cancelled' | 'confirmed' */
  kind: string;
  source: 'WEB' | 'WHATSAPP' | 'PANEL';
}
