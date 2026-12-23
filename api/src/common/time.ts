/** Perú no usa horario de verano: Lima es siempre UTC-05:00. */
export const LIMA_OFFSET = '-05:00';

/** Fecha local de Lima (YYYY-MM-DD) + hora (HH:mm) → instante UTC. */
export function limaDateTime(date: string, time: string): Date {
  return new Date(`${date}T${time}:00${LIMA_OFFSET}`);
}

/** Instante → { date: 'YYYY-MM-DD', time: 'HH:mm', weekday } en hora de Lima. */
export function toLima(d: Date) {
  const local = new Date(d.getTime() - 5 * 3600_000);
  const iso = local.toISOString();
  return { date: iso.slice(0, 10), time: iso.slice(11, 16), weekday: local.getUTCDay() };
}

/** Rango [inicio, fin) de un día de Lima. */
export function limaDayRange(date: string) {
  const start = limaDateTime(date, '00:00');
  return { start, end: new Date(start.getTime() + 86_400_000) };
}

export function todayLima(): string {
  return toLima(new Date()).date;
}

export function minutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

export function hhmm(total: number): string {
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

/** Suma días a una fecha YYYY-MM-DD. */
export function addDays(date: string, days: number): string {
  return new Date(new Date(`${date}T12:00:00Z`).getTime() + days * 86_400_000).toISOString().slice(0, 10);
}
