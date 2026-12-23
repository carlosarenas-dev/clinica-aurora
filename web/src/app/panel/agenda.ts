import { Component, computed, inject, input, OnDestroy, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, type Appointment, type ApptStatus, type Dentist, type Service, type Staff } from '../core/api';
import { Auth } from '../core/auth';
import { addDays, longDate, minutesOf, toLima, todayLima } from '../core/format';
import { Icon } from '../ui/icon';
import { AppointmentModal, type DrawerStart } from './appointment-modal';
import { APPT, APPT_COLOR, APPT_ICON, APPT_ORDER } from './status';

type View = 'dia' | 'semana' | 'mes';
const START = 8 * 60;
const END = 20 * 60;
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DOW = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

/** Lunes de la semana de una fecha. */
function monday(d: string) {
  const wd = new Date(`${d}T12:00:00Z`).getUTCDay();
  return addDays(d, -((wd + 6) % 7));
}

@Component({
  selector: 'app-agenda',
  imports: [FormsModule, AppointmentModal, Icon],
  template: `
    <div class="page">
      <div class="page-head">
        <div>
          <h1>Agenda</h1>
          <p>{{ title() }}</p>
        </div>
        @if (book) {
          <button class="btn" type="button" (click)="drawer.set({ date: day() })"><app-icon name="plus" [size]="16" /> Nueva cita</button>
        } @else {
          <span class="ro-note"><app-icon name="lock" [size]="14" /> Las citas las agenda recepción</span>
        }
      </div>

      <!-- Controles en una sola fila -->
      <div class="toolbar sheet">
        <div class="seg" role="tablist" aria-label="Vista">
          <button type="button" role="tab" [class.on]="view() === 'dia'" (click)="setView('dia')"><app-icon name="list" [size]="15" /> Día</button>
          <button type="button" role="tab" [class.on]="view() === 'semana'" (click)="setView('semana')"><app-icon name="cal-range" [size]="15" /> Semana</button>
          <button type="button" role="tab" [class.on]="view() === 'mes'" (click)="setView('mes')"><app-icon name="grid" [size]="15" /> Mes</button>
        </div>
        <div class="nav">
          <button class="icon-btn" type="button" (click)="go(-1)" aria-label="Anterior"><app-icon name="prev" [size]="18" /></button>
          <button class="btn ghost sm" type="button" (click)="setDay(today)">Hoy</button>
          <button class="icon-btn" type="button" (click)="go(1)" aria-label="Siguiente"><app-icon name="next" [size]="18" /></button>
          <input type="date" [ngModel]="day()" (ngModelChange)="setDay($event)" aria-label="Ir a fecha" />
        </div>
        <select class="dsel" [class.dup]="view() === 'dia'" [ngModel]="dentistFilter()" (ngModelChange)="dentistFilter.set($event)" aria-label="Odontólogo">
          <option [ngValue]="0">Todos los odontólogos</option>
          @for (d of dentists(); track d.id) { <option [ngValue]="d.id">{{ d.firstName }} {{ d.lastName }}</option> }
        </select>
        <select [ngModel]="statusFilter()" (ngModelChange)="statusFilter.set($event)" aria-label="Estado">
          <option value="">Activas (sin canceladas)</option>
          <option value="ALL">Todas</option>
          @for (s of order; track s) { <option [value]="s">{{ appt[s].label }}</option> }
        </select>
      </div>

      <ul class="stats">
        @for (s of order; track s) {
          <li><i [style.background]="color[s]"></i><app-icon [name]="icon[s]" [size]="14" />{{ appt[s].label }} <b>{{ counts()[s] }}</b></li>
        }
      </ul>

      @switch (view()) {
        @case ('dia') {
          <div class="dchips" role="tablist" aria-label="Odontólogo">
            @for (d of dentists(); track d.id) {
              <button type="button" role="tab" [class.on]="dentistFilter() === d.id" (click)="dentistFilter.set(d.id)"><i [style.background]="d.color"></i>{{ d.firstName }} {{ d.lastName.split(' ')[0] }} <b>{{ ofDentistAll(day(), d.id) }}</b></button>
            }
          </div>
          <div class="board sheet">
            <div class="grid" [style.--cols]="dayCols().length">
              <div class="corner"></div>
              @for (d of dayCols(); track d.id) {
                <div class="col-head"><i [style.background]="d.color"></i>{{ d.firstName }} {{ d.lastName }}<small>{{ ofDentist(day(), d.id).length }} citas</small></div>
              }
              <div class="hours" [style.height.px]="height(1.6)">
                @for (h of hours; track h) { <span [style.top.px]="(h - start) * 1.6">{{ label(h) }}</span> }
              </div>
              @for (d of dayCols(); track d.id) {
                <div class="col" [class.ro]="!book" [style.height.px]="height(1.6)" (click)="emptyClick($event, day(), d.id, 1.6)">
                  @for (b of workBlocks(day(), d.id, 1.6); track $index) { <div class="work" [style.top.px]="b.top" [style.height.px]="b.height"></div> }
                  @for (h of hours; track h) { <div class="line" [style.top.px]="(h - start) * 1.6"></div> }
                  @if (nowTop(day(), 1.6); as t) { <div class="now" [style.top.px]="t"></div> }
                  @for (a of place(ofDentist(day(), d.id), 1.6); track a.id) {
                    <button type="button" class="appt" [class]="a.status" [style.top.px]="a.top" [style.height.px]="a.height" [style.--c]="color[a.status]" (click)="$event.stopPropagation(); drawer.set({ id: a.id })">
                      <b>{{ a.time }} · {{ a.patient.firstName }} {{ a.patient.lastName }}</b>
                      <span>{{ a.service?.name ?? 'Consulta' }}</span>
                      <em><app-icon [name]="icon[a.status]" [size]="11" /> {{ appt[a.status].label }}</em>
                    </button>
                  }
                </div>
              }
            </div>
          </div>
          <p class="hint muted"><app-icon name="info" [size]="14" /> @if (book) { Haz clic en una franja blanca (horario del odontólogo) para agendar ahí. } Las franjas blancas son el horario de atención; el color de cada cita indica su estado.</p>
        }

        @case ('semana') {
          <div class="board sheet">
            <div class="grid week" [style.--cols]="7">
              <div class="corner"></div>
              @for (d of weekDays(); track d.date) {
                <button type="button" class="col-head day-head" [class.today]="d.date === today" (click)="setDay(d.date); setView('dia')">
                  <span>{{ d.dow }}</span><strong>{{ d.n }}</strong><small>{{ d.count }} citas</small>
                </button>
              }
              <div class="hours" [style.height.px]="height(1.1)">
                @for (h of hours; track h) { <span [style.top.px]="(h - start) * 1.1">{{ label(h) }}</span> }
              </div>
              @for (d of weekDays(); track d.date) {
                <div class="col" [class.ro]="!book" [style.height.px]="height(1.1)" (click)="emptyClick($event, d.date, dentistFilter() || undefined, 1.1)">
                  @for (h of hours; track h) { <div class="line" [style.top.px]="(h - start) * 1.1"></div> }
                  @if (nowTop(d.date, 1.1); as t) { <div class="now" [style.top.px]="t"></div> }
                  @for (a of place(ofDay(d.date), 1.1); track a.id) {
                    <button type="button" class="appt mini" [class]="a.status" [style.top.px]="a.top" [style.height.px]="a.height" [style.left]="a.left" [style.width]="a.width" [style.--c]="color[a.status]" [style.--d]="a.dentist.color" [title]="a.time + ' ' + a.patient.firstName + ' ' + a.patient.lastName + ' · ' + appt[a.status].label + ' · Dr(a). ' + a.dentist.lastName" (click)="$event.stopPropagation(); drawer.set({ id: a.id })">
                      <b>{{ a.time }} {{ a.patient.lastName }}</b>
                    </button>
                  }
                </div>
              }
            </div>
          </div>
          <p class="hint muted"><app-icon name="info" [size]="14" /> El borde izquierdo es el color del odontólogo y el fondo el estado. Toca el día para verlo en detalle.</p>
        }

        @case ('mes') {
          <div class="month sheet">
            @for (d of dow; track d) { <span class="mh">{{ d }}</span> }
            @for (c of monthCells(); track c.date) {
              <button type="button" class="mday" [class.out]="!c.inMonth" [class.today]="c.date === today" [class.sel]="c.date === day()" (click)="setDay(c.date); setView('dia')">
                <span class="mn">{{ c.n }}</span>
                @if (c.total) {
                  <span class="mbar">
                    @for (s of order; track s) { @if (c.by[s]) { <i [style.flex-grow]="c.by[s]" [style.background]="color[s]"></i> } }
                  </span>
                  <span class="mt"><b>{{ c.total }}</b> {{ c.total === 1 ? 'cita' : 'citas' }}</span>
                  <span class="mlist">
                    @for (a of c.first; track a.id) { <span><i [style.background]="a.dentist.color"></i>{{ time(a.startsAt) }} {{ a.patient.lastName }}</span> }
                    @if (c.total > c.first.length) { <span class="more">+{{ c.total - c.first.length }} más</span> }
                  </span>
                }
              </button>
            }
          </div>
        }
      }
    </div>

    @if (drawer(); as start) {
      <app-appointment-modal [start]="start" [services]="services()" [dentists]="dentists()" (closed)="drawer.set(null); $event && load()" />
    }
  `,
  styles: `
    .page-head { margin-bottom: 1rem; }
    .toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 0.6rem 1rem; padding: 0.75rem 1rem; margin-bottom: 0.75rem; }
    .toolbar select { width: auto; padding: 0.45rem 0.7rem; }
    .seg { display: inline-flex; background: var(--porcelain); border-radius: var(--r-pill); padding: 3px; }
    .seg button { all: unset; cursor: pointer; display: inline-flex; align-items: center; gap: 0.35rem; padding: 0.4rem 0.9rem; border-radius: var(--r-pill); font-weight: 600; font-size: 0.88rem; color: var(--slate); }
    .seg button.on { background: var(--white); color: var(--ink); box-shadow: 0 1px 3px rgb(25 33 79 / 0.15); }
    .nav { display: flex; align-items: center; gap: 0.35rem; }
    .nav input { width: auto; padding: 0.4rem 0.6rem; }
    .icon-btn { all: unset; cursor: pointer; width: 2rem; height: 2rem; border-radius: 50%; display: grid; place-items: center; border: 1.5px solid var(--line); color: var(--ink); }
    .icon-btn:hover { border-color: var(--ink); }
    .stats { list-style: none; margin: 0 0 0.75rem; padding: 0; display: flex; flex-wrap: wrap; gap: 0.4rem 1.1rem; font-size: 0.84rem; color: var(--slate); }
    .stats li { display: inline-flex; align-items: center; gap: 0.35rem; } .stats i { width: 10px; height: 10px; border-radius: 3px; } .stats b { color: var(--text); }

    .board { padding: 0; overflow: auto; max-height: calc(100dvh - 15rem); }
    .dchips { display: none; gap: 0.4rem; margin-bottom: 0.6rem; overflow-x: auto; }
    .dchips button { all: unset; cursor: pointer; flex-shrink: 0; display: inline-flex; align-items: center; gap: 0.4rem; padding: 0.45rem 0.85rem; border-radius: var(--r-pill); border: 1.5px solid var(--line); background: var(--white); font-size: 0.86rem; font-weight: 600; color: var(--text); }
    .dchips button.on { border-color: var(--ink); background: var(--ink); color: var(--white); }
    .dchips i { width: 8px; height: 8px; border-radius: 50%; } .dchips b { font-weight: 500; opacity: 0.75; }
    @media (max-width: 700px) {
      .dchips { display: flex; }
      .dsel.dup { display: none; } /* en vista día ya están las pestañas de odontólogo */
      .toolbar { padding: 0.65rem; gap: 0.5rem; }
      .toolbar select { flex: 1 1 100%; width: 100%; }
      .nav { flex: 1 1 100%; } .nav input { flex: 1; min-width: 0; }
      .seg { width: 100%; } .seg button { flex: 1; justify-content: center; }
      .grid { grid-template-columns: 3rem repeat(var(--cols), minmax(0, 1fr)); }
      .grid.week { grid-template-columns: 2.6rem repeat(7, minmax(88px, 1fr)); }
      .board { max-height: none; }
      .page-head .btn { padding: 0.55rem 0.9rem; }
    }
    .grid { display: grid; grid-template-columns: 3.5rem repeat(var(--cols), minmax(190px, 1fr)); }
    .grid.week { grid-template-columns: 3.5rem repeat(7, minmax(110px, 1fr)); }
    .corner, .col-head { position: sticky; top: 0; z-index: 3; background: var(--white); border-bottom: 1.5px solid var(--line); }
    .col-head { padding: 0.7rem; font-weight: 600; color: var(--ink); display: flex; align-items: center; gap: 0.45rem; border-left: 1px solid var(--line); }
    .col-head i { width: 0.7rem; height: 0.7rem; border-radius: 50%; } .col-head small { margin-left: auto; font-weight: 500; color: var(--slate); font-size: 0.75rem; }
    .day-head { all: unset; position: sticky; top: 0; z-index: 3; background: var(--white); border-bottom: 1.5px solid var(--line); border-left: 1px solid var(--line); cursor: pointer; display: grid; justify-items: center; padding: 0.5rem; }
    .day-head span { font-size: 0.75rem; color: var(--slate); text-transform: uppercase; } .day-head strong { font: 650 1.3rem var(--display); color: var(--ink); } .day-head small { font-size: 0.72rem; color: var(--slate); }
    .day-head.today strong { background: var(--gum); color: var(--white); border-radius: 50%; width: 2.1rem; height: 2.1rem; display: grid; place-items: center; }
    .day-head:hover { background: var(--porcelain); }
    .hours { position: relative; }
    .hours span { position: absolute; right: 0.5rem; transform: translateY(-50%); font-size: 0.75rem; color: var(--slate); font-variant-numeric: tabular-nums; }
    .hours span:first-child { transform: none; }
    .col { position: relative; border-left: 1px solid var(--line); background: repeating-linear-gradient(-45deg, #f3f4f8 0 6px, #eef0f5 6px 12px); cursor: copy; }
    .col.ro { cursor: default; }
    .week .col { background: var(--white); }
    .work { position: absolute; left: 0; right: 0; background: var(--white); }
    .line { position: absolute; left: 0; right: 0; border-top: 1px solid color-mix(in srgb, var(--line) 70%, transparent); pointer-events: none; }
    .now { position: absolute; left: 0; right: 0; border-top: 2px solid var(--gum); z-index: 2; pointer-events: none; }
    .now::before { content: ''; position: absolute; left: -4px; top: -5px; width: 8px; height: 8px; border-radius: 50%; background: var(--gum); }
    .appt { position: absolute; left: 4px; right: 4px; z-index: 1; text-align: left; border: 0; border-left: 4px solid var(--c); border-radius: 6px; background: color-mix(in srgb, var(--c) 13%, white); padding: 0.25rem 0.45rem; font: 0.78rem/1.25 var(--body); color: var(--text); overflow: hidden; cursor: pointer; display: grid; align-content: start; }
    .appt:hover { background: color-mix(in srgb, var(--c) 24%, white); z-index: 2; }
    .appt b { font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .appt span { color: var(--slate); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .appt em { font-style: normal; font-size: 0.7rem; font-weight: 600; color: var(--slate); display: inline-flex; align-items: center; gap: 0.2rem; }
    .appt.CANCELLED { opacity: 0.55; } .appt.CANCELLED b { text-decoration: line-through; }
    .appt.mini { right: auto; border-left-color: var(--d); padding: 0.1rem 0.3rem; font-size: 0.7rem; box-shadow: inset 0 -2px 0 var(--c); }
    .hint { margin-top: 0.75rem; font-size: 0.85rem; display: flex; align-items: center; gap: 0.35rem; }

    .month { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 1px; background: var(--line); padding: 0; overflow: hidden; }
    .mh { background: var(--white); text-align: center; font-size: 0.75rem; font-weight: 600; color: var(--slate); padding: 0.5rem; text-transform: uppercase; letter-spacing: 0.05em; }
    .mday { all: unset; box-sizing: border-box; background: var(--white); min-height: 7.5rem; padding: 0.45rem; display: flex; flex-direction: column; gap: 0.3rem; cursor: pointer; min-width: 0; }
    .mday:hover { background: var(--porcelain); }
    .mday.out { background: #fafbfc; } .mday.out .mn { color: #b8bccb; }
    .mday.sel { box-shadow: inset 0 0 0 2px var(--ink); }
    .mn { font: 650 0.95rem var(--display); color: var(--ink); width: 1.8rem; height: 1.8rem; display: grid; place-items: center; }
    .mday.today .mn { background: var(--gum); color: var(--white); border-radius: 50%; }
    .mbar { display: flex; gap: 2px; height: 6px; } .mbar i { border-radius: 2px; flex-basis: 0; min-width: 2px; }
    .mt { font-size: 0.75rem; color: var(--slate); } .mt b { color: var(--text); }
    .mlist { display: grid; gap: 1px; font-size: 0.72rem; color: var(--text); }
    .mlist span { display: flex; align-items: center; gap: 0.25rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .mlist i { width: 6px; height: 6px; border-radius: 50%; flex-shrink: 0; } .mlist .more { color: var(--slate); }
    .ro-note { display: inline-flex; align-items: center; gap: 0.4rem; font-size: 0.85rem; color: var(--slate); background: var(--white); border: 1px solid var(--line); border-radius: var(--r-pill); padding: 0.4rem 0.8rem; }
    @media (max-width: 760px) { .mday { min-height: 4.2rem; } .mlist, .mt { display: none; } }
  `,
})
export class AgendaPage implements OnInit, OnDestroy {
  private readonly api = inject(Api);
  private readonly auth = inject(Auth);
  readonly nueva = input<string>();
  /** Agendar es de recepción (permiso agenda.book); el resto solo consulta y cierra sus citas. */
  protected readonly book = this.auth.can('agenda.book');
  readonly estado = input<string>();
  /** ?vista=semana|mes abre la agenda en esa vista (enlace desde el inicio). */
  readonly vista = input<string>();
  /** ?fecha=AAAA-MM-DD abre la agenda en ese día (enlaces de "Próximos días" del inicio). */
  readonly fecha = input<string>();
  readonly today = todayLima();
  readonly view = signal<View>('dia');
  readonly day = signal(todayLima());
  readonly dentists = signal<Dentist[]>([]);
  readonly staff = signal<Staff[]>([]);
  readonly services = signal<Service[]>([]);
  readonly items = signal<Appointment[]>([]);
  readonly drawer = signal<DrawerStart | null>(null);
  readonly tick = signal(Date.now());
  readonly dentistFilter = signal(0);
  readonly statusFilter = signal('');
  private timer?: ReturnType<typeof setInterval>;

  readonly start = START;
  readonly hours = Array.from({ length: (END - START) / 60 + 1 }, (_, i) => START + i * 60);
  readonly order = APPT_ORDER;
  readonly dow = DOW;
  protected readonly appt = APPT;
  protected readonly color = APPT_COLOR;
  protected readonly icon = APPT_ICON;

  /** Rango que se carga según la vista. */
  readonly range = computed(() => {
    const d = this.day();
    if (this.view() === 'dia') return { from: d, to: d };
    if (this.view() === 'semana') { const m = monday(d); return { from: m, to: addDays(m, 6) }; }
    const first = `${d.slice(0, 8)}01`;
    const m = monday(first);
    return { from: m, to: addDays(m, 41) };
  });

  readonly title = computed(() => {
    const d = this.day();
    if (this.view() === 'dia') return longDate(d).replace(/^./, (c) => c.toUpperCase());
    if (this.view() === 'semana') {
      const { from, to } = this.range();
      return `Semana del ${Number(from.slice(8))} ${MONTHS[Number(from.slice(5, 7)) - 1]} al ${Number(to.slice(8))} ${MONTHS[Number(to.slice(5, 7)) - 1]}`;
    }
    const m = MONTHS[Number(d.slice(5, 7)) - 1];
    return `${m[0].toUpperCase()}${m.slice(1)} ${d.slice(0, 4)}`;
  });

  readonly visible = computed(() => {
    const f = this.statusFilter();
    const dent = this.dentistFilter();
    return this.items().filter((a) => (!dent || a.dentist.id === dent) && (f === 'ALL' ? true : f ? a.status === f : a.status !== 'CANCELLED'));
  });
  /** Conteo por estado del período visible (en la vista mes, solo los días del mes). */
  readonly counts = computed(() => {
    const month = this.day().slice(0, 7);
    const c = Object.fromEntries(APPT_ORDER.map((s) => [s, 0])) as Record<ApptStatus, number>;
    const dent = this.dentistFilter();
    for (const a of this.items()) {
      if (dent && a.dentist.id !== dent) continue;
      if (this.view() === 'mes' && toLima(a.startsAt).date.slice(0, 7) !== month) continue;
      c[a.status]++;
    }
    return c;
  });
  readonly dayCols = computed(() => (this.dentistFilter() ? this.dentists().filter((d) => d.id === this.dentistFilter()) : this.dentists()));

  readonly weekDays = computed(() => {
    const m = this.range().from;
    return Array.from({ length: 7 }, (_, i) => {
      const date = addDays(m, i);
      return { date, dow: DOW[i], n: Number(date.slice(8)), count: this.ofDay(date).length };
    });
  });

  readonly monthCells = computed(() => {
    const month = this.day().slice(0, 7);
    const byDate = new Map<string, Appointment[]>();
    for (const a of this.visible()) {
      const d = toLima(a.startsAt).date;
      byDate.set(d, [...(byDate.get(d) ?? []), a]);
    }
    const from = this.range().from;
    const cells = Array.from({ length: 42 }, (_, i) => {
      const date = addDays(from, i);
      const list = byDate.get(date) ?? [];
      const by = Object.fromEntries(APPT_ORDER.map((s) => [s, list.filter((a) => a.status === s).length])) as Record<ApptStatus, number>;
      return { date, n: Number(date.slice(8)), inMonth: date.slice(0, 7) === month, total: list.length, by, first: list.slice(0, 3) };
    });
    // Si la última fila es entera del mes siguiente, se quita.
    return cells.slice(35).every((c) => !c.inMonth) ? cells.slice(0, 35) : cells;
  });

  async ngOnInit() {
    const v = this.vista();
    if (v === 'semana' || v === 'mes' || v === 'dia') this.view.set(v);
    // El odontólogo ve su semana de un vistazo (en celular, su día).
    else if (this.auth.user()?.role === 'DENTIST' && !matchMedia('(max-width: 700px)').matches) this.view.set('semana');
    const f = this.fecha();
    if (f && /^\d{4}-\d{2}-\d{2}$/.test(f)) this.day.set(f);
    const [dentists, services, staff] = await Promise.all([
      this.api.get<Dentist[]>('staff/dentists'),
      this.api.get<Service[]>('treatments'),
      this.api.get<Staff[]>('staff'),
    ]);
    this.dentists.set(dentists);
    this.services.set(services);
    this.staff.set(staff);
    const me = this.auth.user();
    if (me?.role === 'DENTIST') this.dentistFilter.set(me.id);
    if (this.estado()) { this.statusFilter.set(this.estado()!); this.view.set('mes'); }
    await this.load();
    // En celular se ve un odontólogo a la vez: el que más citas tiene hoy.
    if (!this.dentistFilter() && matchMedia('(max-width: 700px)').matches && dentists.length) {
      const best = [...dentists].sort((a, b) => this.ofDentistAll(this.day(), b.id) - this.ofDentistAll(this.day(), a.id))[0];
      this.dentistFilter.set(best.id);
    }
    if (this.nueva() && this.book) this.drawer.set({ date: this.day() });
    this.timer = setInterval(() => this.tick.set(Date.now()), 60_000);
  }
  ngOnDestroy() { clearInterval(this.timer); }

  async load() {
    this.items.set(await this.api.get<Appointment[]>('appointments', this.range()));
  }

  setView(v: View) { this.view.set(v); void this.load(); }
  setDay(d: string) { if (!d) return; this.day.set(d); void this.load(); }
  go(n: number) {
    const d = this.day();
    if (this.view() === 'dia') return this.setDay(addDays(d, n));
    if (this.view() === 'semana') return this.setDay(addDays(d, 7 * n));
    const dt = new Date(`${d.slice(0, 8)}01T12:00:00Z`);
    dt.setUTCMonth(dt.getUTCMonth() + n);
    this.setDay(dt.toISOString().slice(0, 10));
  }

  label(m: number) { return `${String(Math.floor(m / 60)).padStart(2, '0')}:00`; }
  time(iso: string) { return toLima(iso).time; }
  height(px: number) { return (END - START) * px; }
  nowTop(date: string, px: number) {
    const n = toLima(new Date(this.tick()));
    if (n.date !== date) return null;
    const m = minutesOf(n.time);
    return m >= START && m <= END ? (m - START) * px : null;
  }

  ofDay(date: string) { return this.visible().filter((a) => toLima(a.startsAt).date === date); }
  ofDentist(date: string, id: number) { return this.ofDay(date).filter((a) => a.dentist.id === id); }
  ofDentistAll(date: string, id: number) { return this.items().filter((a) => a.dentist.id === id && a.status !== 'CANCELLED' && toLima(a.startsAt).date === date).length; }

  /** Posiciona citas; las que se solapan (dos odontólogos en la vista semana) se reparten el ancho. */
  place(list: Appointment[], px: number) {
    const rows = list.map((a) => {
      const s = minutesOf(toLima(a.startsAt).time);
      const e = minutesOf(toLima(a.endsAt).time);
      return { ...a, s, e, time: toLima(a.startsAt).time, top: (s - START) * px, height: Math.max((e - s) * px - 2, 20), lane: 0, lanes: 1, left: '4px', width: 'calc(100% - 8px)' };
    });
    for (const r of rows) {
      const overl = rows.filter((o) => o !== r && o.s < r.e && r.s < o.e);
      const used = new Set(overl.filter((o) => rows.indexOf(o) < rows.indexOf(r)).map((o) => o.lane));
      while (used.has(r.lane)) r.lane++;
    }
    for (const r of rows) {
      const group = rows.filter((o) => o.s < r.e && r.s < o.e);
      r.lanes = Math.max(...group.map((o) => o.lane)) + 1;
      if (r.lanes > 1) { r.left = `calc(${(r.lane / r.lanes) * 100}% + 2px)`; r.width = `calc(${100 / r.lanes}% - 4px)`; }
    }
    return rows;
  }

  workBlocks(date: string, dentistId: number, px: number) {
    const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
    const s = this.staff().find((x) => x.id === dentistId);
    return (s?.schedules ?? []).filter((b) => b.weekday === weekday).map((b) => ({
      top: (minutesOf(b.startTime) - START) * px,
      height: (minutesOf(b.endTime) - minutesOf(b.startTime)) * px,
    }));
  }

  emptyClick(ev: MouseEvent, date: string, dentistId: number | undefined, px: number) {
    if (date < this.today || !this.book) return;
    const rect = (ev.currentTarget as HTMLElement).getBoundingClientRect();
    const m = START + Math.floor((ev.clientY - rect.top) / px / 30) * 30;
    const time = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    this.drawer.set({ date, time, dentistId });
  }
}
