import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { Api } from '../core/api';
import { Auth } from '../core/auth';
import { errorMessage } from '../core/format';
import { Icon } from '../ui/icon';
import { Notify } from '../ui/toast';

type EditableRole = 'DENTIST' | 'RECEPTION' | 'ASSISTANT';
interface PermDef { key: string; group: string; label: string }
interface Matrix { permissions: PermDef[]; roles: Record<'ADMIN' | EditableRole, string[]> }

const ROLES: { id: 'ADMIN' | EditableRole; label: string; icon: string; hint: string }[] = [
  { id: 'ADMIN', label: 'Administración', icon: 'shield-ok', hint: 'Acceso total, no se puede limitar' },
  { id: 'DENTIST', label: 'Odontólogos', icon: 'tooth', hint: 'Atienden y llevan la historia clínica' },
  { id: 'RECEPTION', label: 'Recepción', icon: 'calendar', hint: 'Agenda, cobra y atiende mensajes' },
  { id: 'ASSISTANT', label: 'Asistentes', icon: 'user', hint: 'Apoyo en consultorio' },
];

/** Para qué menú del panel sirve cada permiso (se muestra bajo el nombre). */
const MENU_OF: Record<string, string> = {
  agenda: 'Menú Agenda', patients: 'Menú Pacientes', billing: 'Menú Caja', messages: 'Menú Mensajes web',
  chat: 'Menú WhatsApp', reports: 'Menú Reportes', staff: 'Menú Personal', catalog: 'Menú Servicios', settings: 'Menú Datos de la clínica',
};
/** Permisos que dependen de otro: sin el padre se apagan solos. */
const PARENT: Record<string, string> = { 'agenda.book': 'agenda', 'patients.edit': 'patients', files: 'patients', clinical: 'patients' };

/** Accesos y roles: qué ve y qué puede hacer cada rol del personal. Solo administración. */
@Component({
  selector: 'app-access',
  imports: [Icon],
  template: `
    <div class="page">
      <div class="page-head">
        <div>
          <h1>Accesos y roles</h1>
          <p>Marca qué puede ver y hacer cada rol. Los menús del panel aparecen o se ocultan según estos permisos y aplican al instante.</p>
        </div>
        <div class="actions">
          <button class="btn ghost" type="button" [disabled]="busy()" (click)="reset()"><app-icon name="undo" [size]="16" /> Valores sugeridos</button>
          <button class="btn" type="button" [disabled]="!dirty() || busy()" (click)="save()"><app-icon name="save" [size]="16" /> Guardar cambios</button>
        </div>
      </div>

      @if (dirty()) { <p class="alert warn"><app-icon name="info" [size]="16" /> Tienes cambios sin guardar.</p> }

      @if (m(); as mx) {
        <!-- Resumen por rol -->
        <div class="roles">
          @for (r of roles; track r.id) {
            <div class="role" [class.locked]="r.id === 'ADMIN'">
              <span class="ic"><app-icon [name]="r.icon" /></span>
              <div><strong>{{ r.label }}</strong><span>{{ r.hint }}</span></div>
              <b class="n">{{ count(r.id) }}<small>/{{ mx.permissions.length }}</small></b>
            </div>
          }
        </div>

        <!-- Matriz -->
        <section class="sheet matrix-wrap">
          <table class="matrix">
            <thead>
              <tr>
                <th class="perm">Permiso</th>
                @for (r of roles; track r.id) { <th><app-icon [name]="r.icon" [size]="15" /><span>{{ r.label }}</span></th> }
              </tr>
            </thead>
            @for (g of groups(); track g.name) {
              <tbody>
                <tr class="grp"><th [attr.colspan]="roles.length + 1">{{ g.name }}</th></tr>
                @for (p of g.items; track p.key) {
                  <tr [class.child]="parent[p.key]">
                    <th class="perm" scope="row">{{ p.label }}@if (menuOf[p.key]) { <small>{{ menuOf[p.key] }}</small> }</th>
                    @for (r of roles; track r.id) {
                      <td>
                        @if (r.id === 'ADMIN') {
                          <span class="tick locked" title="Administración siempre tiene acceso"><app-icon name="lock" [size]="13" /></span>
                        } @else {
                          <label class="tick" [class.off]="parent[p.key] && !has(r.id, parent[p.key])">
                            <input type="checkbox" [checked]="has(r.id, p.key)" [disabled]="parent[p.key] && !has(r.id, parent[p.key])" (change)="toggle(r.id, p.key)" [attr.aria-label]="p.label + ' · ' + r.label" />
                            <span><app-icon name="check" [size]="14" [stroke]="3" /></span>
                          </label>
                        }
                      </td>
                    }
                  </tr>
                }
              </tbody>
            }
          </table>
        </section>
        <p class="muted foot-note"><app-icon name="info" [size]="14" /> Las cuentas del personal se crean en <b>Personal y horarios</b>; ahí se asigna el rol de cada persona.</p>
      } @else {
        <p class="muted">Cargando…</p>
      }
    </div>
  `,
  styles: `
    .actions { display: flex; gap: 0.5rem; flex-wrap: wrap; }
    .roles { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 210px), 1fr)); gap: 0.75rem; margin-bottom: 1rem; }
    .role { display: flex; align-items: center; gap: 0.7rem; background: var(--white); border: 1px solid var(--line); border-radius: var(--r-md); padding: 0.8rem 0.9rem; min-width: 0; }
    .role .ic { width: 2.3rem; height: 2.3rem; border-radius: 50%; display: grid; place-items: center; background: color-mix(in srgb, var(--ink) 8%, white); color: var(--ink); flex-shrink: 0; }
    .role.locked .ic { background: var(--gum-soft); color: var(--gum); }
    .role > div { display: grid; min-width: 0; flex: 1; }
    .role strong { font-size: 0.95rem; }
    .role span { font-size: 0.78rem; color: var(--slate); line-height: 1.25; }
    .role .n { font: 700 1.25rem var(--display); color: var(--ink); }
    .role .n small { font-size: 0.75rem; color: var(--slate); font-weight: 500; }
    .matrix-wrap { padding: 0; overflow-x: auto; }
    .matrix { width: 100%; border-collapse: collapse; min-width: 640px; }
    .matrix th, .matrix td { padding: 0.6rem 0.75rem; border-bottom: 1px solid var(--line); text-align: center; }
    .matrix thead th { position: sticky; top: 0; background: var(--white); font-size: 0.8rem; font-weight: 600; color: var(--slate); white-space: nowrap; }
    .matrix thead th app-icon { vertical-align: -3px; margin-right: 0.3rem; }
    .matrix th.perm { text-align: left; font-weight: 500; color: var(--text); font-size: 0.92rem; width: 46%; }
    .matrix th.perm small { display: block; font-size: 0.74rem; color: var(--slate); font-weight: 400; }
    .matrix tr.child th.perm { padding-left: 1.9rem; position: relative; }
    .matrix tr.child th.perm::before { content: ''; position: absolute; left: 1rem; top: 0; bottom: 50%; width: 0.55rem; border-left: 1.5px solid var(--line); border-bottom: 1.5px solid var(--line); border-bottom-left-radius: 4px; }
    .matrix tr.grp th { text-align: left; background: var(--porcelain); font-size: 0.72rem; letter-spacing: 0.08em; text-transform: uppercase; color: var(--slate); padding: 0.45rem 0.75rem; }
    .matrix tbody tr:not(.grp):hover { background: color-mix(in srgb, var(--ink) 3%, white); }
    .tick { display: inline-grid; place-items: center; cursor: pointer; position: relative; }
    .tick input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: inherit; }
    .tick span { width: 1.45rem; height: 1.45rem; border-radius: 6px; border: 1.5px solid #c5cad8; display: grid; place-items: center; color: transparent; background: var(--white); transition: background 0.12s, border-color 0.12s; }
    .tick input:checked + span { background: var(--ink); border-color: var(--ink); color: var(--white); }
    .tick input:focus-visible + span { outline: 2px solid var(--gum); outline-offset: 2px; }
    .tick.off { cursor: not-allowed; opacity: 0.4; }
    .tick.locked { width: 1.45rem; height: 1.45rem; border-radius: 6px; background: var(--gum-soft); color: var(--gum); cursor: default; }
    .foot-note { display: flex; align-items: center; gap: 0.4rem; margin-top: 0.9rem; font-size: 0.85rem; }
    .alert { margin-bottom: 1rem; }
  `,
})
export class AccessPage implements OnInit {
  private readonly api = inject(Api);
  private readonly auth = inject(Auth);
  private readonly notify = inject(Notify);
  readonly m = signal<Matrix | null>(null);
  readonly dirty = signal(false);
  readonly busy = signal(false);
  protected readonly roles = ROLES;
  protected readonly menuOf = MENU_OF;
  protected readonly parent = PARENT;

  readonly groups = computed(() => {
    const out: { name: string; items: PermDef[] }[] = [];
    for (const p of this.m()?.permissions ?? []) {
      const g = out.find((x) => x.name === p.group);
      if (g) g.items.push(p);
      else out.push({ name: p.group, items: [p] });
    }
    return out;
  });

  async ngOnInit() {
    this.m.set(await this.api.get<Matrix>('access'));
  }

  has(role: string, key: string) {
    return !!this.m()?.roles[role as EditableRole]?.includes(key);
  }
  count(role: string) {
    return this.m()?.roles[role as EditableRole]?.length ?? 0;
  }

  toggle(role: EditableRole, key: string) {
    const mx = this.m();
    if (!mx) return;
    let list = mx.roles[role].includes(key) ? mx.roles[role].filter((k) => k !== key) : [...mx.roles[role], key];
    // Quitar un permiso padre apaga los que dependen de él.
    list = list.filter((k) => !PARENT[k] || list.includes(PARENT[k]));
    this.m.set({ ...mx, roles: { ...mx.roles, [role]: list } });
    this.dirty.set(true);
  }

  async save() {
    const mx = this.m();
    if (!mx) return;
    this.busy.set(true);
    try {
      const { DENTIST, RECEPTION, ASSISTANT } = mx.roles;
      this.m.set(await this.api.put<Matrix>('access', { DENTIST, RECEPTION, ASSISTANT }));
      this.dirty.set(false);
      await this.auth.refresh();
      this.notify.ok('Accesos guardados. Se aplican en la próxima acción de cada usuario.');
    } catch (e) {
      this.notify.error(errorMessage(e));
    } finally {
      this.busy.set(false);
    }
  }

  async reset() {
    if (!(await this.notify.confirm('¿Volver a los valores sugeridos?', 'Cada rol recupera los permisos recomendados para una clínica dental.', 'Restablecer'))) return;
    this.busy.set(true);
    try {
      this.m.set(await this.api.post<Matrix>('access/reset', {}));
      this.dirty.set(false);
      this.notify.ok('Permisos restablecidos.');
    } catch (e) {
      this.notify.error(errorMessage(e));
    } finally {
      this.busy.set(false);
    }
  }
}
