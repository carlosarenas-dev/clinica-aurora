import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, type Appointment, type Dentist, type Report } from '../core/api';
import { addDays, dmy, money, todayLima, toLima } from '../core/format';
import { Bars, Columns, Heat, Line, SegBar } from '../ui/charts';
import { Icon } from '../ui/icon';
import { APPT, APPT_COLOR, APPT_ICON, APPT_INK, APPT_ORDER, PAY, SOURCE } from './status';

type Preset = '7' | '30' | '90' | 'mes' | 'mes-ant' | 'anio' | 'custom';

/** Reportes para administración: filtros en una fila, indicadores, gráficos y la tabla detallada exportable. */
@Component({
  selector: 'app-reports',
  imports: [FormsModule, Icon, Columns, Line, Bars, SegBar, Heat],
  template: `
    <div class="page">
      <div class="page-head">
        <div><h1>Reportes</h1><p>{{ rangeLabel() }}</p></div>
        <button class="btn ghost" type="button" (click)="exportCsv()" [disabled]="!rows().length"><app-icon name="download" [size]="16" /> Exportar CSV</button>
      </div>

      <div class="filters sheet">
        <div class="seg">
          @for (p of presets; track p[0]) { <button type="button" [class.on]="preset() === p[0]" (click)="setPreset(p[0])">{{ p[1] }}</button> }
        </div>
        <label class="inl"><span>Desde</span><input type="date" [ngModel]="from()" (ngModelChange)="from.set($event); preset.set('custom'); load()" /></label>
        <label class="inl"><span>Hasta</span><input type="date" [ngModel]="to()" (ngModelChange)="to.set($event); preset.set('custom'); load()" /></label>
        <select [ngModel]="dentistId()" (ngModelChange)="dentistId.set($event); load()" aria-label="Odontólogo">
          <option [ngValue]="0">Todos los odontólogos</option>
          @for (d of dentists(); track d.id) { <option [ngValue]="d.id">{{ d.firstName }} {{ d.lastName }}</option> }
        </select>
      </div>

      @if (r(); as r) {
        <div class="kpis">
          <div class="kpi"><span class="ic blue"><app-icon name="calendar" /></span><strong>{{ r.totals.appointments }}</strong><span>citas en el período</span></div>
          <div class="kpi"><span class="ic green"><app-icon name="ok" /></span><strong>{{ r.totals.attended }}</strong><span>atendidas · {{ r.totals.patientsSeen }} pacientes</span></div>
          <div class="kpi"><span class="ic green"><app-icon name="money" /></span><strong>{{ money(r.totals.income) }}</strong><span>cobrado · ticket {{ money(r.totals.avgTicket) }}</span></div>
          <div class="kpi"><span class="ic violet"><app-icon name="alert" /></span><strong>{{ pct(r.totals.noShowRate) }}</strong><span>inasistencia · {{ pct(r.totals.cancelRate) }} cancelación</span></div>
          <div class="kpi"><span class="ic amber"><app-icon name="user-plus" /></span><strong>{{ r.totals.newPatients }}</strong><span>pacientes nuevos · {{ r.totals.totalPatients }} en total</span></div>
          <div class="kpi" [class.warn]="r.totals.unpaid"><span class="ic amber"><app-icon name="wallet" /></span><strong>{{ r.totals.unpaid }}</strong><span>citas sin pago registrado</span></div>
        </div>

        <div class="grid">
          <section class="sheet span2">
            <header class="sh"><h2><app-icon name="chart" /> Citas por {{ bucketLabel() }} y estado</h2></header>
            <app-columns [data]="perBucket()" [series]="series" [height]="230" />
          </section>
          <section class="sheet">
            <header class="sh"><h2><app-icon name="cal-check" /> Distribución por estado</h2></header>
            <app-segbar [parts]="statusParts()" />
            <table class="data compact">
              <tbody>
                @for (s of order; track s) {
                  <tr><td><app-icon [name]="icon[s]" [size]="14" /> {{ appt[s].label }}</td><td class="num">{{ r.byStatus[s] }}</td><td class="num muted">{{ share(r.byStatus[s], r.totals.appointments) }}</td></tr>
                }
              </tbody>
            </table>
          </section>
          <section class="sheet span2">
            <header class="sh"><h2><app-icon name="money" /> Ingresos por {{ bucketLabel() }}</h2><span class="muted">pagos registrados en las citas</span></header>
            <app-line [data]="incomeBucket()" prefix="S/ " [height]="210" />
          </section>
          <section class="sheet">
            <header class="sh"><h2><app-icon name="card" /> Medios de pago</h2></header>
            <app-bars [rows]="methodRows()" [money]="true" />
            <header class="sh sub"><h2><app-icon name="inbox" /> Origen de las citas</h2></header>
            <app-bars [rows]="sourceRows()" />
          </section>
          <section class="sheet">
            <header class="sh"><h2><app-icon name="users" /> Por odontólogo</h2></header>
            <div class="table-wrap"><table class="data compact">
              <thead><tr><th>Odontólogo</th><th class="num">Citas</th><th class="num">Atendidas</th><th class="num">Ingresos</th></tr></thead>
              <tbody>
                @for (d of r.byDentist; track d.id) {
                  <tr><td><i class="dot" [style.background]="d.color"></i>{{ d.firstName }} {{ d.lastName }}</td><td class="num">{{ d.count }}</td><td class="num">{{ d.completed }}</td><td class="num">{{ money(d.income) }}</td></tr>
                }
              </tbody>
            </table></div>
          </section>
          <section class="sheet">
            <header class="sh"><h2><app-icon name="tooth" /> Tratamientos más pedidos</h2></header>
            <app-bars [rows]="serviceRows()" />
          </section>
          <section class="sheet">
            <header class="sh"><h2><app-icon name="clock" /> Horas con más demanda</h2></header>
            <app-heat [cells]="r.heat" />
          </section>
        </div>

        <section class="sheet detail">
          <header class="sh">
            <h2><app-icon name="list" /> Detalle de citas <span class="count">{{ filtered().length }}</span></h2>
            <div class="tf">
              <div class="search"><app-icon name="search" [size]="15" /><input [(ngModel)]="q" placeholder="Paciente, DNI o tratamiento" /></div>
              <select [(ngModel)]="st" aria-label="Estado"><option value="">Todos los estados</option>@for (s of order; track s) { <option [value]="s">{{ appt[s].label }}</option> }</select>
            </div>
          </header>
          <div class="table-wrap">
            <table class="data">
              <thead><tr><th>Fecha</th><th>Paciente</th><th>Tratamiento</th><th>Odontólogo</th><th>Origen</th><th>Estado</th><th>Pago</th><th class="num">Monto</th></tr></thead>
              <tbody>
                @for (a of paged(); track a.id) {
                  <tr>
                    <td class="nowrap">{{ dmy(a.startsAt) }} <span class="muted">{{ time(a.startsAt) }}</span></td>
                    <td>{{ a.patient.lastName }}, {{ a.patient.firstName }}<br /><small class="muted">DNI {{ a.patient.docNumber }}</small></td>
                    <td>{{ a.service?.name ?? 'Consulta' }}</td>
                    <td class="nowrap"><i class="dot" [style.background]="a.dentist.color"></i>{{ a.dentist.lastName }}</td>
                    <td>{{ source[a.source] }}</td>
                    <td><span class="status" [class]="appt[a.status].tone">{{ appt[a.status].label }}</span></td>
                    <td>{{ a.paymentMethod ? pay[a.paymentMethod] : '—' }}</td>
                    <td class="num">{{ a.paidAmount ? money(a.paidAmount) : '—' }}</td>
                  </tr>
                } @empty { <tr><td colspan="8" class="empty">Sin citas con esos filtros.</td></tr> }
              </tbody>
            </table>
          </div>
          @if (pages() > 1) {
            <div class="pager">
              <button class="btn ghost sm" type="button" [disabled]="page() === 0" (click)="page.set(page() - 1)"><app-icon name="prev" [size]="14" /></button>
              <span>Página {{ page() + 1 }} de {{ pages() }}</span>
              <button class="btn ghost sm" type="button" [disabled]="page() >= pages() - 1" (click)="page.set(page() + 1)"><app-icon name="next" [size]="14" /></button>
            </div>
          }
        </section>
      } @else {
        <p class="muted">Cargando reportes…</p>
      }
    </div>
  `,
  styles: `
    .filters { display: flex; flex-wrap: wrap; align-items: center; gap: 0.6rem 1rem; padding: 0.75rem 1rem; margin-bottom: 1rem; }
    .filters select, .filters input { width: auto; padding: 0.4rem 0.6rem; }
    .inl { display: flex; align-items: center; gap: 0.4rem; font-size: 0.85rem; color: var(--slate); }
    .seg { display: inline-flex; flex-wrap: wrap; background: var(--porcelain); border-radius: var(--r-pill); padding: 3px; }
    .seg button { all: unset; cursor: pointer; padding: 0.35rem 0.8rem; border-radius: var(--r-pill); font-weight: 600; font-size: 0.84rem; color: var(--slate); }
    .seg button.on { background: var(--white); color: var(--ink); box-shadow: 0 1px 3px rgb(25 33 79 / 0.15); }
    .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 280px), 1fr)); gap: 0.75rem; margin-bottom: 1.25rem; }
    .kpi { display: grid; grid-template-columns: auto 1fr; column-gap: 0.75rem; align-items: center; background: var(--white); border: 1px solid var(--line); border-radius: var(--r-md); padding: 0.9rem 1rem; }
    .kpi .ic { grid-row: span 2; } .kpi strong { white-space: nowrap; font: 650 1.45rem/1.1 var(--display); color: var(--ink); } .kpi > span:last-child { font-size: 0.8rem; color: var(--slate); }
    .kpi.warn { background: var(--warn-soft); border-color: color-mix(in srgb, var(--warn) 45%, transparent); }
    .ic { width: 2.4rem; height: 2.4rem; border-radius: 12px; display: grid; place-items: center; }
    .ic.blue { background: #e3eefc; color: #1b64be; } .ic.amber { background: #fdf1dc; color: #9a6a00; } .ic.green { background: #e1f3ea; color: #1f7a4d; } .ic.violet { background: #ece8fc; color: #5a3fd0; }
    .grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 1.25rem; margin-bottom: 1.25rem; }
    .span2 { grid-column: span 2; }
    @media (max-width: 1100px) { .grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } .span2 { grid-column: 1 / -1; } }
    @media (max-width: 700px) { .grid { grid-template-columns: minmax(0, 1fr); } }
    .sh { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 0.5rem 1rem; margin-bottom: 1rem; }
    .sh h2 { font-size: 1.05rem; display: flex; align-items: center; gap: 0.45rem; } .sh h2 app-icon { color: var(--gum); } .sh .muted { font-size: 0.82rem; }
    .sh.sub { margin-top: 1.4rem; }
    .compact { margin-top: 1rem; font-size: 0.86rem; } .compact td { padding: 0.4rem 0.5rem; } .compact td app-icon { vertical-align: -2px; margin-right: 0.25rem; color: var(--slate); }
    .dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-right: 0.4rem; }
    .count { font: 600 0.72rem var(--body); background: var(--ink); color: var(--white); border-radius: var(--r-pill); padding: 0.15rem 0.5rem; }
    .tf { display: flex; flex-wrap: wrap; gap: 0.5rem; } .tf select { width: auto; padding: 0.4rem 0.6rem; }
    .search { display: flex; align-items: center; gap: 0.4rem; border: 1.5px solid var(--line); border-radius: var(--r-sm); padding: 0 0.6rem; color: var(--slate); }
    .search input { border: 0; padding: 0.4rem 0; width: 14rem; } .search input:focus { outline: none; } .search:focus-within { border-color: var(--ink); }
    .table-wrap { overflow-x: auto; } .nowrap, td.num, th.num { white-space: nowrap; }
    .compact td:first-child { white-space: nowrap; }
    .pager { display: flex; justify-content: center; align-items: center; gap: 0.75rem; margin-top: 1rem; font-size: 0.88rem; color: var(--slate); }
  `,
})
export class ReportsPage implements OnInit {
  private readonly api = inject(Api);
  readonly r = signal<Report | null>(null);
  readonly rows = signal<Appointment[]>([]);
  readonly dentists = signal<Dentist[]>([]);
  readonly preset = signal<Preset>('30');
  readonly from = signal(addDays(todayLima(), -29));
  readonly to = signal(todayLima());
  readonly dentistId = signal(0);
  readonly page = signal(0);
  private readonly qs = signal('');
  private readonly sts = signal('');
  get q() { return this.qs(); } set q(v: string) { this.qs.set(v); this.page.set(0); }
  get st() { return this.sts(); } set st(v: string) { this.sts.set(v); this.page.set(0); }

  readonly presets: [Preset, string][] = [['7', '7 días'], ['30', '30 días'], ['90', '90 días'], ['mes', 'Este mes'], ['mes-ant', 'Mes anterior'], ['anio', 'Este año']];
  readonly order = APPT_ORDER;
  readonly series = APPT_ORDER.map((k) => ({ key: k, label: APPT[k].label, color: APPT_COLOR[k] }));
  protected readonly appt = APPT;
  protected readonly icon = APPT_ICON;
  protected readonly source = SOURCE;
  protected readonly pay = PAY as Record<string, string>;
  protected readonly money = money;
  protected readonly dmy = dmy;

  readonly rangeLabel = computed(() => `Del ${dmy(`${this.from()}T12:00:00Z`)} al ${dmy(`${this.to()}T12:00:00Z`)}`);
  /** Más de 62 días: se agrupa por semana para que las barras no queden ilegibles. */
  readonly weekly = computed(() => (this.r()?.daily.length ?? 0) > 62);
  readonly bucketLabel = computed(() => (this.weekly() ? 'semana' : 'día'));
  private readonly buckets = computed(() => {
    const daily = this.r()?.daily ?? [];
    if (!this.weekly()) return daily.map((d) => ({ label: `${d.date.slice(8)}/${d.date.slice(5, 7)}`, d: [d] }));
    const out: { label: string; d: typeof daily }[] = [];
    daily.forEach((d, i) => { if (i % 7 === 0) out.push({ label: `${d.date.slice(8)}/${d.date.slice(5, 7)}`, d: [] }); out[out.length - 1].d.push(d); });
    return out;
  });
  readonly perBucket = computed(() => this.buckets().map((b) => ({ label: b.label, sub: this.weekly() ? 'semana' : undefined, values: Object.fromEntries(APPT_ORDER.map((k) => [k, b.d.reduce((a, d) => a + d[k], 0)])) as Record<string, number> })));
  readonly incomeBucket = computed(() => this.buckets().map((b) => ({ label: b.label, value: Math.round(b.d.reduce((a, d) => a + d.income, 0)) })));
  readonly statusParts = computed(() => APPT_ORDER.map((k) => ({ key: k, label: APPT[k].label, value: this.r()?.byStatus[k] ?? 0, color: APPT_COLOR[k], ink: APPT_INK[k] })));
  readonly methodRows = computed(() => Object.entries(this.r()?.byMethod ?? {}).map(([k, v]) => ({ label: PAY[k] ?? k, value: v.amount, hint: `${v.count} pagos` })).sort((a, b) => b.value - a.value));
  readonly sourceRows = computed(() => Object.entries(this.r()?.bySource ?? {}).map(([k, v]) => ({ label: SOURCE[k] ?? k, value: v })).sort((a, b) => b.value - a.value));
  readonly serviceRows = computed(() => (this.r()?.byService ?? []).slice(0, 8).map((s) => ({ label: s.name, value: s.count, hint: money(s.income) })));

  readonly filtered = computed(() => {
    const q = this.qs().trim().toLowerCase();
    const st = this.sts();
    return this.rows().filter((a) => (!st || a.status === st) && (!q || `${a.patient.firstName} ${a.patient.lastName} ${a.patient.docNumber} ${a.service?.name ?? ''}`.toLowerCase().includes(q)));
  });
  readonly pages = computed(() => Math.ceil(this.filtered().length / 25));
  readonly paged = computed(() => this.filtered().slice(this.page() * 25, this.page() * 25 + 25));

  time = (iso: string) => toLima(iso).time;
  pct = (v: number) => `${(v * 100).toFixed(1)} %`;
  share = (v: number, t: number) => (t ? `${Math.round((v / t) * 100)} %` : '—');

  async ngOnInit() {
    this.dentists.set(await this.api.get<Dentist[]>('staff/dentists'));
    await this.load();
  }

  setPreset(p: Preset) {
    const t = todayLima();
    this.preset.set(p);
    if (p === '7' || p === '30' || p === '90') { this.from.set(addDays(t, -(Number(p) - 1))); this.to.set(t); }
    if (p === 'mes') { this.from.set(`${t.slice(0, 8)}01`); this.to.set(t); }
    if (p === 'mes-ant') { const last = addDays(`${t.slice(0, 8)}01`, -1); this.from.set(`${last.slice(0, 8)}01`); this.to.set(last); }
    if (p === 'anio') { this.from.set(`${t.slice(0, 4)}-01-01`); this.to.set(t); }
    void this.load();
  }

  async load() {
    if (!this.from() || !this.to() || this.from() > this.to()) return;
    const q = { from: this.from(), to: this.to(), dentistId: this.dentistId() || undefined };
    const [r, rows] = await Promise.all([this.api.get<Report>('reports/summary', q), this.api.get<Appointment[]>('reports/appointments', q)]);
    this.r.set(r);
    this.rows.set(rows);
    this.page.set(0);
  }

  exportCsv() {
    const head = ['Fecha', 'Hora', 'Paciente', 'DNI', 'Celular', 'Tratamiento', 'Odontólogo', 'Origen', 'Estado', 'Medio de pago', 'N.º operación', 'Monto'];
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = this.filtered().map((a) => [
      toLima(a.startsAt).date, toLima(a.startsAt).time, `${a.patient.lastName}, ${a.patient.firstName}`, a.patient.docNumber, a.patient.phone ?? '',
      a.service?.name ?? 'Consulta', `${a.dentist.firstName} ${a.dentist.lastName}`, SOURCE[a.source] ?? a.source, APPT[a.status].label,
      a.paymentMethod ? PAY[a.paymentMethod] : '', a.paymentRef ?? '', a.paidAmount ?? '',
    ].map(esc).join(';'));
    const blob = new Blob(['﻿' + [head.map(esc).join(';'), ...lines].join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `citas_${this.from()}_${this.to()}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
}
