import { Component, computed, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { Api } from '../core/api';
import { Auth, type Perm } from '../core/auth';
import { Icon } from '../ui/icon';
import { NotifyHost } from '../ui/toast';

const ROLE: Record<string, string> = { ADMIN: 'Administración', DENTIST: 'Odontología', RECEPTION: 'Recepción', ASSISTANT: 'Asistencia' };

/** Menú del panel por secciones. Cada entrada se muestra solo si el rol tiene el permiso (Accesos y roles). */
const MENU: { title: string; items: { to: string; label: string; icon: string; perm: Perm | 'admin' }[] }[] = [
  { title: 'Atención', items: [
    { to: '/panel/agenda', label: 'Agenda', icon: 'calendar', perm: 'agenda' },
    { to: '/panel/pacientes', label: 'Pacientes', icon: 'users', perm: 'patients' },
  ] },
  { title: 'Caja', items: [{ to: '/panel/caja', label: 'Caja y comprobantes', icon: 'receipt', perm: 'billing' }] },
  { title: 'Comunicación', items: [
    { to: '/panel/mensajes', label: 'Mensajes web', icon: 'mail', perm: 'messages' },
    { to: '/panel/whatsapp', label: 'WhatsApp', icon: 'chat', perm: 'chat' },
  ] },
  { title: 'Gestión', items: [
    { to: '/panel/reportes', label: 'Reportes', icon: 'chart', perm: 'reports' },
    { to: '/panel/personal', label: 'Personal y horarios', icon: 'user', perm: 'staff' },
    { to: '/panel/servicios', label: 'Servicios y precios', icon: 'tag', perm: 'catalog' },
    { to: '/panel/configuracion', label: 'Datos de la clínica', icon: 'building', perm: 'settings' },
    { to: '/panel/accesos', label: 'Accesos y roles', icon: 'key', perm: 'admin' },
  ] },
];

@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, Icon, NotifyHost],
  template: `
    <div class="layout" [class.nav-open]="open()">
      <header class="topbar">
        <button class="menu" type="button" (click)="open.set(!open())" [attr.aria-expanded]="open()" aria-label="Menú"><app-icon name="menu" [size]="20" /></button>
        <a routerLink="/panel" class="brand-sm">Aurora</a>
      </header>
      <div class="scrim" (click)="open.set(false)"></div>
      <aside>
        <a routerLink="/panel" class="brand" (click)="open.set(false)">
          <svg viewBox="0 0 32 32" aria-hidden="true"><path d="M9 4c-4 0-6 3-6 7 0 5 2 7 3 12 .6 3 1.4 5 3 5 2 0 2-4 3-7 .5-1.5 1.2-2 2-2h0c.8 0 1.5.5 2 2 1 3 1 7 3 7 1.6 0 2.4-2 3-5 1-5 3-7 3-12 0-4-2-7-6-7-3 0-4 2-7 2S12 4 9 4Z" /></svg>
          Aurora
        </a>
        <nav (click)="open.set(false)" aria-label="Secciones del panel">
          <a routerLink="/panel" routerLinkActive="on" [routerLinkActiveOptions]="{ exact: true }"><app-icon name="home" /> Inicio</a>
          @for (g of menu(); track g.title) {
            <span class="group">{{ g.title }}</span>
            @for (i of g.items; track i.to) {
              <a [routerLink]="i.to" routerLinkActive="on"><app-icon [name]="i.icon" /> {{ i.label }}
                @if (i.to === '/panel/whatsapp' && unread()) {<b>{{ unread() }}</b>}
              </a>
            }
          }
        </nav>
        <div class="me">
          <span class="av">{{ (user()?.firstName ?? ' ')[0] }}{{ (user()?.lastName ?? ' ')[0] }}</span>
          <div>
            <strong>{{ user()?.firstName }} {{ user()?.lastName }}</strong>
            <span>{{ role() }}</span>
          </div>
          <button type="button" (click)="auth.signOut()" aria-label="Cerrar sesión" title="Cerrar sesión"><app-icon name="logout" [size]="18" /></button>
        </div>
      </aside>
      <main><router-outlet /></main>
    </div>
    <app-notify-host />
  `,
  styles: `
    .layout { display: grid; grid-template-columns: 248px 1fr; min-height: 100dvh; }
    aside { background: var(--ink); color: #d8dcf0; display: flex; flex-direction: column; padding: 1.25rem 0.85rem; position: sticky; top: 0; height: 100dvh; overflow-y: auto; }
    .brand { display: flex; align-items: center; gap: 0.5rem; font: 700 1.45rem var(--display); color: var(--white); text-decoration: none; padding: 0 0.6rem 1.5rem; }
    .brand svg { width: 1.6rem; fill: var(--gum); }
    nav { display: grid; gap: 0.15rem; align-content: start; flex: 1; }
    nav a { color: #c7cce6; text-decoration: none; padding: 0.55rem 0.7rem; border-radius: var(--r-sm); font-weight: 500; display: flex; align-items: center; gap: 0.65rem; font-size: 0.95rem; }
    nav a app-icon { opacity: 0.8; }
    nav a:hover { background: color-mix(in srgb, white 8%, transparent); color: var(--white); }
    nav a.on { background: var(--white); color: var(--ink); }
    nav a.on app-icon { opacity: 1; color: var(--gum); }
    nav b { margin-left: auto; background: var(--gum); color: var(--white); font-size: 0.72rem; border-radius: var(--r-pill); padding: 0.05rem 0.45rem; }
    .group { font-size: 0.7rem; letter-spacing: 0.08em; text-transform: uppercase; color: #8f96c2; padding: 1rem 0.7rem 0.25rem; }
    .me { display: flex; align-items: center; gap: 0.6rem; padding: 0.85rem 0.5rem 0; border-top: 1px solid color-mix(in srgb, white 14%, transparent); font-size: 0.88rem; }
    .me > div { display: grid; flex: 1; min-width: 0; }
    .me strong { color: var(--white); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .me span:not(.av) { color: #8f96c2; font-size: 0.8rem; }
    .av { width: 2.1rem; height: 2.1rem; border-radius: 50%; background: var(--gum); color: var(--white); display: grid; place-items: center; font: 600 0.78rem var(--display); flex-shrink: 0; }
    .me button { all: unset; cursor: pointer; color: #c7cce6; display: grid; place-items: center; width: 2rem; height: 2rem; border-radius: 50%; }
    .me button:hover { background: color-mix(in srgb, white 10%, transparent); color: var(--white); }
    main { min-width: 0; }
    .topbar, .scrim { display: none; }
    @media (max-width: 900px) {
      .layout { grid-template-columns: 1fr; grid-template-rows: auto 1fr; align-content: start; }
      .topbar { display: flex; align-items: center; gap: 0.75rem; position: sticky; top: 0; z-index: 30; background: var(--ink); padding: 0.6rem 1rem; }
      .menu { all: unset; cursor: pointer; color: var(--white); display: grid; place-items: center; width: 2.25rem; height: 2.25rem; border-radius: var(--r-sm); }
      .brand-sm { font: 700 1.2rem var(--display); color: var(--white); text-decoration: none; }
      aside { position: fixed; inset: 0 auto 0 0; width: 270px; z-index: 50; transform: translateX(-100%); transition: transform 0.2s; }
      .nav-open aside { transform: none; }
      .nav-open .scrim { display: block; position: fixed; inset: 0; z-index: 45; background: color-mix(in srgb, var(--ink-deep) 40%, transparent); }
    }
  `,
})
export class Shell implements OnInit, OnDestroy {
  protected readonly auth = inject(Auth);
  private readonly api = inject(Api);
  readonly open = signal(false);
  readonly unread = signal(0);
  readonly user = this.auth.user;
  readonly role = computed(() => ROLE[this.user()?.role ?? ''] ?? '');
  readonly menu = computed(() => {
    this.user();
    return MENU.map((g) => ({ ...g, items: g.items.filter((i) => this.auth.can(i.perm)) })).filter((g) => g.items.length);
  });
  private timer?: ReturnType<typeof setInterval>;

  ngOnInit() {
    if (!this.auth.can('chat')) return;
    const poll = () => this.api.get<{ unread: number }[]>('whatsapp/conversations').then((c) => this.unread.set(c.reduce((a, x) => a + x.unread, 0))).catch(() => undefined);
    void poll();
    this.timer = setInterval(poll, 15000);
  }
  ngOnDestroy() {
    clearInterval(this.timer);
  }
}
