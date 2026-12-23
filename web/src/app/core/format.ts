/** Utilidades de fecha en hora de Lima (UTC-5 fija) y formato. */
export function toLima(iso: string | Date) {
  const d = new Date(new Date(iso).getTime() - 5 * 3600_000).toISOString();
  return { date: d.slice(0, 10), time: d.slice(11, 16) };
}
export function todayLima() {
  return toLima(new Date()).date;
}
export function addDays(date: string, n: number) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const DAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
export function longDate(date: string) {
  const d = new Date(`${date}T12:00:00Z`);
  return `${DAYS[d.getUTCDay()]} ${d.getUTCDate()} de ${MONTHS[d.getUTCMonth()]}`;
}
export function shortDay(date: string) {
  const d = new Date(`${date}T12:00:00Z`);
  return { dow: DAYS[d.getUTCDay()].slice(0, 3), day: d.getUTCDate(), month: MONTHS[d.getUTCMonth()].slice(0, 3) };
}
export function money(v: string | number | null | undefined) {
  return `S/ ${Number(v ?? 0).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
export function minutesOf(t: string) {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
}
export function errorMessage(e: unknown): string {
  const err = e as { error?: { message?: string | string[] }; message?: string };
  const m = err?.error?.message ?? err?.message ?? 'Algo salió mal';
  return Array.isArray(m) ? m.join(' · ') : m;
}

/** Edad en años a partir de la fecha de nacimiento. */
export function age(birth: string | null | undefined) {
  if (!birth) return null;
  return Math.floor((Date.now() - new Date(birth).getTime()) / (365.25 * 86_400_000));
}

/** Iniciales para avatares. */
export function initials(first: string, last: string) {
  return `${first.trim()[0] ?? ''}${last.trim()[0] ?? ''}`.toUpperCase();
}

/** dd/mm/aaaa a partir de un instante. */
export function dmy(iso: string) {
  const d = toLima(iso).date;
  return `${d.slice(8)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
}
