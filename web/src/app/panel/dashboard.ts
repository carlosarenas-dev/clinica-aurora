import { Component, computed, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api, type Appointment, type Dashboard, type Dentist, type FollowUp, type PatientRow, type Report, type Service } from '../core/api';
import { Auth } from '../core/auth';
import { addDays, errorMessage, initials, longDate, minutesOf, money, shortDay, todayLima, toLima } from '../core/format';
import { Bars, Columns, Line, SegBar } from '../ui/charts';
import { Avatar } from '../ui/avatar';
import { Icon } from '../ui/icon';
import { Notify } from '../ui/toast';
import { AppointmentModal, type DrawerStart } from './appointment-modal';
import { APPT, APPT_COLOR, APPT_ICON, APPT_INK, APPT_ORDER, SOURCE } from './status';

@Component({
  selector: 'app-dashboard',
  imports: [RouterLink, AppointmentModal, Icon, Avatar, Columns, Line, Bars, SegBar],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.scss',
})
export class DashboardPage implements OnInit, OnDestroy {
  protected readonly auth = inject(Auth);
  private readonly api = inject(Api);
  private readonly notify = inject(Notify);
  readonly data = signal<Dashboard | null>(null);
  readonly report = signal<Report | null>(null);
  readonly busy = signal<number | null>(null);
  readonly drawer = signal<DrawerStart | null>(null);
  readonly services = signal<Service[]>([]);
  readonly dentists = signal<Dentist[]>([]);
  readonly now = signal(toLima(new Date()).time);
  private clock?: ReturnType<typeof setInterval>;

  protected readonly role = this.auth.user()?.role;
  protected readonly dentist = this.role === 'DENTIST';
  /** Qué bloques ve cada quien sale de sus permisos (Accesos y roles), no del nombre del rol. */
  protected readonly reports = this.auth.can('reports');
  protected readonly book = this.auth.can('agenda.book');
  protected readonly money = money;
  protected readonly appt = APPT;
  protected readonly apptIcon = APPT_ICON;
  protected readonly source = SOURCE;
  protected readonly ini = initials;

  readonly greeting = computed(() => {
    const u = this.auth.user();
    if (!u) return '';
    const h = Number(this.now().slice(0, 2));
    const hi = h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches';
    return `${hi}, ${this.dentist ? `Dr${u.firstName.endsWith('a') ? 'a' : ''}. ${u.lastName}` : u.firstName}`;
  });
  readonly today = computed(() => { const d = this.data()?.today; return d ? longDate(d).replace(/^./, (c) => c.toUpperCase()) : ''; });

  /** Hoy agrupado por odontólogo, con el estado "ahora / siguiente / terminada" de cada cita. */
  readonly board = computed(() => {
    const f = this.focus();
    const appts = f?.items ?? [];
    // En otro día no hay "en consulta" ni "siguiente": todo es futuro.
    const now = f?.today ? this.now() : '00:00';
    const ids = [...new Set(appts.map((a) => a.dentist.id))];
    return ids.map((id) => {
      const list = appts.filter((a) => a.dentist.id === id);
      const nextIdx = list.findIndex((a) => toLima(a.endsAt).time > now && a.status !== 'CANCELLED');
      return {
        dentist: list[0].dentist,
        total: list.length,
        items: list.map((a, i) => {
          const s = toLima(a.startsAt).time;
          const e = toLima(a.endsAt).time;
          return { a, start: s, end: e, live: s <= now && now < e && a.status !== 'CANCELLED', next: i === nextIdx && s > now, past: e <= now };
        }),
      };
    });
  });
  readonly nextUp = computed(() => {
    for (const col of this.board()) for (const x of col.items) if (x.live || x.next) return x;
    return null;
  });


  /**
   * Día que muestra el tablero: hoy; si un odontólogo no tiene citas hoy, su próximo día con citas
   * (así el inicio siempre enseña a quién va a atender, sin repetir el calendario de la Agenda).
   */
  readonly focus = computed(() => {
    const d = this.data();
    if (!d) return null;
    if (d.appointments.length || this.book) return { date: d.today, today: true, items: d.appointments };
    const first = d.upcoming[0];
    if (!first) return { date: d.today, today: true, items: [] as Appointment[] };
    const date = toLima(first.startsAt).date;
    return { date, today: false, items: d.upcoming.filter((a) => toLima(a.startsAt).date === date) };
  });

  readonly focusTitle = computed(() => {
    const f = this.focus();
    if (!this.dentist) return 'Hoy en la clínica';
    if (!f || f.today) return 'Tus pacientes de hoy';
    return `Tu próximo día de consulta: ${longDate(f.date)}`;
  });

  /** Próximos 6 días en una franja: cuántas citas y de qué hora a qué hora. Cada día abre la Agenda. */
  readonly nextDays = computed(() => {
    const d = this.data();
    if (!d) return [];
    return Array.from({ length: 6 }, (_, i) => addDays(d.today, i + 1))
      .map((date) => {
        const items = d.upcoming.filter((a) => toLima(a.startsAt).date === date);
        const sd = shortDay(date);
        return {
          date, dow: sd.dow, day: sd.day, month: sd.month, count: items.length,
          range: items.length ? `${toLima(items[0].startsAt).time} – ${toLima(items[items.length - 1].endsAt).time}` : '',
          sunday: new Date(`${date}T12:00:00Z`).getUTCDay() === 0,
        };
      })
      .filter((x) => !x.sunday || x.count);
  });
  readonly maxDay = computed(() => Math.max(1, ...this.nextDays().map((x) => x.count)));

  // Gráficos (últimos 30 días, solo administración)
  readonly series = APPT_ORDER.map((k) => ({ key: k, label: APPT[k].label, color: APPT_COLOR[k] }));
  readonly perDay = computed(() => (this.report()?.daily ?? []).map((d) => ({
    label: `${d.date.slice(8)}/${d.date.slice(5, 7)}`,
    values: Object.fromEntries(APPT_ORDER.map((k) => [k, d[k]])) as Record<string, number>,
  })));
  readonly incomeDaily = computed(() => (this.report()?.daily ?? []).map((d) => ({ label: `${d.date.slice(8)}/${d.date.slice(5, 7)}`, value: d.income })));
  readonly statusParts = computed(() => APPT_ORDER.map((k) => ({ key: k, label: APPT[k].label, value: this.report()?.byStatus[k] ?? 0, color: APPT_COLOR[k], ink: APPT_INK[k] })));
  readonly dentistRows = computed(() => (this.report()?.byDentist ?? []).map((d) => ({ label: `${d.firstName} ${d.lastName}`, value: d.income, color: d.color, hint: `${d.count} citas` })));

  readonly todoCount = computed(() => {
    const d = this.data();
    if (!d) return 0;
    const t = d.todo;
    return this.urgentUnpaid().length + t.changes.length + t.followUps.length + t.noInvoice.length + t.messages.length;
  });
  /** En «Por hacer» solo entran los cobros de hoy a pasado mañana; el resto no apura. */
  readonly urgentUnpaid = computed(() => (this.data()?.unpaid ?? []).filter((a) => toLima(a.startsAt).date <= addDays(todayLima(), 2)));
  readonly laterUnpaid = computed(() => (this.data()?.pendingConfirmations ?? 0) - this.urgentUnpaid().length);
  /** Cita sin pagar que es hoy o mañana: hay que escribirle ya. */
  soon = (a: Appointment) => toLima(a.startsAt).date <= addDays(todayLima(), 1);
  dueLabel(date: string) {
    const d = date.slice(0, 10);
    const t = todayLima();
    return d < t ? `debía ser el ${longDate(d)}` : `sugerido para el ${longDate(d)}`;
  }

  bookFollowUp(f: FollowUp) {
    const d = f.dueDate.slice(0, 10);
    this.drawer.set({
      followUpId: f.id, dentistId: f.dentist.id, serviceId: f.service?.id, date: d < todayLima() ? todayLima() : d,
      patient: { ...f.patient, email: null, birthDate: null } as PatientRow,
      notes: `Control pedido por Dr(a). ${f.dentist.lastName}${f.note ? ': ' + f.note : ''}`,
    });
  }
  private async act(id: number, fn: () => Promise<unknown>, msg: string) {
    this.busy.set(id);
    try {
      await fn();
      this.notify.ok(msg);
      await this.load();
    } catch (e) {
      this.notify.error(errorMessage(e));
    } finally {
      this.busy.set(null);
    }
  }
  dismiss(id: number) { return this.act(id, () => this.api.post(`follow-ups/${id}/dismiss`), 'Control descartado'); }
  invoice(a: Appointment) { return this.act(a.id, () => this.api.post(`appointments/${a.id}/invoice`, { type: 'BOLETA' }), 'Boleta emitida'); }
  /** Boletas de todos los cobros pendientes, una tras otra (cada una va a SUNAT por separado). */
  invoiceAll() {
    const list = this.data()?.todo.noInvoice ?? [];
    return this.act(-1, async () => {
      let ok = 0;
      for (const a of list) { try { await this.api.post(`appointments/${a.id}/invoice`, { type: 'BOLETA' }); ok++; } catch { /* sigue con las demás */ } }
      if (ok < list.length) throw new Error(`Se emitieron ${ok} de ${list.length}; revisa las demás en Caja`);
    }, `${list.length} boletas emitidas`);
  }
  readMsg(id: number) { return this.act(id, () => this.api.patch(`dashboard/messages/${id}/read`, {}), 'Mensaje atendido'); }

  time = (iso: string) => toLima(iso).time;
  day = (iso: string) => longDate(toLima(iso).date);
  wa = (phone: string) => 'https://wa.me/51' + phone.replace(/\D/g, '').slice(-9);

  async ngOnInit() {
    this.clock = setInterval(() => this.now.set(toLima(new Date()).time), 30_000);
    await this.load();
    const [services, dentists] = await Promise.all([this.api.get<Service[]>('treatments'), this.api.get<Dentist[]>('staff/dentists')]);
    this.services.set(services);
    this.dentists.set(dentists);
  }
  ngOnDestroy() { clearInterval(this.clock); }

  async load() {
    const to = todayLima();
    const [d, r] = await Promise.all([
      this.api.get<Dashboard>('dashboard'),
      this.reports ? this.api.get<Report>('reports/summary', { from: addDays(to, -29), to }) : Promise.resolve(null),
    ]);
    this.data.set(d);
    this.report.set(r);
  }

  async cancel(a: Appointment) {
    const ok = await this.notify.confirm('¿Cancelar la cita?', `${a.patient.firstName} ${a.patient.lastName} · ${this.day(a.startsAt)}, ${this.time(a.startsAt)}. La hora quedará libre.`, 'Cancelar cita', true);
    if (!ok) return;
    this.busy.set(a.id);
    try {
      await this.api.post(`appointments/${a.id}/cancel`, {});
      this.notify.ok('Cita cancelada');
      await this.load();
    } catch (e) {
      this.notify.error(errorMessage(e));
    } finally {
      this.busy.set(null);
    }
  }
}
