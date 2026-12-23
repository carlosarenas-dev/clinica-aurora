import { Component, inject, OnInit, signal } from '@angular/core';
import { Api, type ContactMessage, type MessagesPage } from '../core/api';
import { dmy, errorMessage, toLima } from '../core/format';
import { Icon } from '../ui/icon';
import { Notify } from '../ui/toast';

type Filter = 'pendientes' | 'atendidos' | 'todos';
const TOPIC: Record<string, { label: string; icon: string }> = {
  cita: { label: 'Quiere una cita', icon: 'calendar' },
  consulta: { label: 'Consulta', icon: 'info' },
  presupuesto: { label: 'Presupuesto', icon: 'money' },
  reclamo: { label: 'Reclamo', icon: 'shield' },
  otro: { label: 'Otro', icon: 'chat' },
};

/** Bandeja de mensajes del formulario de la web: contadores, filtros y estado atendido/pendiente. */
@Component({
  selector: 'app-messages',
  imports: [Icon],
  template: `
    <div class="counts">
      <button type="button" [class.on]="filter() === 'todos'" (click)="load('todos')"><app-icon name="inbox" /><strong>{{ counts().total }}</strong><span>totales</span></button>
      <button type="button" [class.on]="filter() === 'pendientes'" class="pend" (click)="load('pendientes')"><app-icon name="bell" /><strong>{{ counts().pending }}</strong><span>por atender</span></button>
      <button type="button" [class.on]="filter() === 'atendidos'" (click)="load('atendidos')"><app-icon name="ok" /><strong>{{ counts().done }}</strong><span>atendidos</span></button>
      <div class="claims" [class.alert]="counts().claims"><app-icon name="shield" /><strong>{{ counts().claims }}</strong><span>reclamos abiertos</span></div>
    </div>

    <ul class="list">
      @for (m of items(); track m.id) {
        <li [class.done]="m.readAt" [class.claim]="m.topic === 'reclamo' && !m.readAt">
          <div class="top">
            <span class="topic"><app-icon [name]="topic(m.topic).icon" [size]="14" /> {{ topic(m.topic).label }}</span>
            <span class="date">{{ stamp(m.createdAt) }}</span>
            @if (m.readAt) {
              <span class="status ok"><app-icon name="check" [size]="12" /> Atendido {{ dmy(m.readAt) }}</span>
            } @else {
              <span class="status warn"><app-icon name="clock" [size]="12" /> Pendiente</span>
            }
          </div>
          <strong class="name">{{ m.name }}</strong>
          <p>{{ m.body }}</p>
          <div class="contact">
            @if (m.phone) { <a [href]="wa(m.phone)" target="_blank" rel="noopener"><app-icon name="phone" [size]="14" /> {{ m.phone }}</a> }
            @if (m.email) { <a [href]="'mailto:' + m.email"><app-icon name="mail" [size]="14" /> {{ m.email }}</a> }
            <span class="sp"></span>
            @if (!m.readAt) {
              <button class="btn sm" type="button" (click)="mark(m, true)"><app-icon name="check" [size]="14" /> Marcar atendido</button>
            } @else {
              <button class="btn ghost sm" type="button" (click)="mark(m, false)"><app-icon name="undo" [size]="14" /> Reabrir</button>
            }
          </div>
        </li>
      } @empty {
        <li class="empty-li"><app-icon name="inbox" [size]="28" /><span>{{ filter() === 'pendientes' ? 'No hay mensajes por atender. ¡Al día!' : 'No hay mensajes aquí.' }}</span></li>
      }
    </ul>
  `,
  styles: `
    .counts { display: grid; grid-template-columns: repeat(auto-fit, minmax(125px, 1fr)); gap: 0.5rem; margin-bottom: 1rem; }
    @media (max-width: 640px) { .counts { grid-template-columns: repeat(2, 1fr); } }
    .counts > * { all: unset; box-sizing: border-box; display: grid; grid-template-columns: auto 1fr; column-gap: 0.55rem; align-items: center; padding: 0.65rem 0.8rem; border: 1.5px solid var(--line); border-radius: var(--r-md); cursor: pointer; background: var(--white); }
    .counts > * app-icon { grid-row: span 2; color: var(--slate); }
    .counts strong { font: 650 1.3rem var(--display); color: var(--ink); line-height: 1; } .counts span { font-size: 0.78rem; color: var(--slate); }
    .counts button:hover { border-color: var(--ink); }
    .counts button.on { border-color: var(--ink); background: var(--porcelain); }
    .counts .pend app-icon { color: var(--warn); }
    .counts .claims { cursor: default; } .counts .claims.alert { border-color: color-mix(in srgb, var(--bad) 40%, transparent); background: var(--bad-soft); } .counts .claims.alert app-icon, .counts .claims.alert strong { color: var(--bad); }
    .list { list-style: none; margin: 0; padding: 0; display: grid; gap: 0.6rem; max-height: 34rem; overflow-y: auto; }
    .list > li:not(.empty-li) { border: 1px solid var(--line); border-left: 4px solid var(--warn); border-radius: var(--r-md); padding: 0.85rem 1rem; display: grid; gap: 0.35rem; background: var(--white); }
    .list > li.done { border-left-color: var(--ok); background: color-mix(in srgb, var(--porcelain) 50%, white); }
    .list > li.claim { border-left-color: var(--bad); }
    .top { display: flex; align-items: center; gap: 0.6rem; flex-wrap: wrap; font-size: 0.8rem; }
    .topic { display: inline-flex; align-items: center; gap: 0.3rem; font-weight: 600; color: var(--ink); }
    .date { color: var(--slate); }
    .top .status { margin-left: auto; display: inline-flex; align-items: center; gap: 0.25rem; }
    .name { font-size: 1rem; color: var(--text); }
    p { margin: 0; color: var(--text); font-size: 0.92rem; white-space: pre-line; }
    .contact { display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem 1rem; font-size: 0.86rem; margin-top: 0.2rem; }
    .contact a { display: inline-flex; align-items: center; gap: 0.3rem; text-decoration: none; }
    .contact a:hover { text-decoration: underline; }
    .sp { flex: 1; }
    .empty-li { display: grid; justify-items: center; gap: 0.5rem; padding: 2rem; color: var(--slate); }
  `,
})
export class MessagesInbox implements OnInit {
  private readonly api = inject(Api);
  private readonly notify = inject(Notify);
  readonly filter = signal<Filter>('pendientes');
  readonly items = signal<ContactMessage[]>([]);
  readonly counts = signal({ total: 0, pending: 0, done: 0, claims: 0 });
  protected readonly dmy = dmy;

  ngOnInit() { void this.load('pendientes'); }

  topic(t: string) { return TOPIC[t] ?? TOPIC['otro']; }
  stamp(iso: string) { return `${dmy(iso)} ${toLima(iso).time}`; }
  wa(phone: string) { return 'https://wa.me/51' + phone.replace(/\D/g, '').slice(-9); }

  async load(f: Filter) {
    this.filter.set(f);
    const r = await this.api.get<MessagesPage>('dashboard/messages', { estado: f });
    this.items.set(r.items);
    this.counts.set(r.counts);
  }

  async mark(m: ContactMessage, done: boolean) {
    try {
      await this.api.patch(`dashboard/messages/${m.id}/${done ? 'read' : 'unread'}`, {});
      this.notify.ok(done ? `Mensaje de ${m.name} marcado como atendido` : 'Mensaje reabierto');
      await this.load(this.filter());
    } catch (e) {
      this.notify.error(errorMessage(e));
    }
  }
}

/** Página propia de la bandeja (menú Comunicación → Mensajes web). */
@Component({
  selector: 'app-messages-page',
  imports: [MessagesInbox],
  template: `
    <div class="page">
      <div class="page-head">
        <div>
          <h1>Mensajes web</h1>
          <p>Lo que escriben los visitantes en el formulario de contacto de la página. Márcalos como atendidos al responder.</p>
        </div>
      </div>
      <section class="sheet"><app-messages /></section>
    </div>
  `,
})
export class MessagesScreen {}
