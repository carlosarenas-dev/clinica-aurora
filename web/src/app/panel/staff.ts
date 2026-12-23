import { Component, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, type Staff } from '../core/api';
import { errorMessage } from '../core/format';

const ROLES: Record<string, string> = { ADMIN: 'Administración', DENTIST: 'Odontólogo(a)', RECEPTION: 'Recepción', ASSISTANT: 'Asistente' };
const DAYS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
type Block = { weekday: number; startTime: string; endTime: string };

@Component({
  selector: 'app-staff',
  imports: [FormsModule],
  template: `
    <div class="page">
      <div class="page-head">
        <div><h1>Personal</h1><p>Accesos al sistema y horarios de atención</p></div>
        <div class="actions">
          <label class="check"><input type="checkbox" [(ngModel)]="all" (ngModelChange)="load()" /> Ver inactivos</label>
          <button class="btn" type="button" (click)="edit(null)">Agregar trabajador</button>
        </div>
      </div>
      <div class="sheet">
        <table class="data stack">
          <thead><tr><th>Nombre</th><th>Rol</th><th>Correo</th><th>Horario</th><th></th></tr></thead>
          <tbody>
            @for (s of list(); track s.id) {
              <tr class="link" [class.off]="!s.active" (click)="edit(s)">
                <td class="head"><i class="dot" [style.background]="s.color"></i><b>{{ s.firstName }} {{ s.lastName }}</b>@if (s.specialty) {<br /><span class="muted">{{ s.specialty }}</span>}</td>
                <td data-label="Rol">{{ roles[s.role] }}</td>
                <td class="muted" data-label="Correo">{{ s.email }}</td>
                <td class="muted" data-label="Horario">{{ summary(s.schedules) }}</td>
                <td class="opt">@if (!s.active) {<span class="status">Inactivo</span>}</td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    </div>

    @if (form(); as f) {
      <div class="drawer-host">
        <div class="backdrop" (click)="form.set(null)"></div>
        <form class="drawer" (ngSubmit)="save()">
          <header><h2>{{ f.id ? f.firstName + ' ' + f.lastName : 'Nuevo trabajador' }}</h2><button class="x" type="button" (click)="form.set(null)" aria-label="Cerrar">✕</button></header>
          <div class="form-grid">
            <label class="field"><span>Nombres</span><input name="fn" [(ngModel)]="f.firstName" required /></label>
            <label class="field"><span>Apellidos</span><input name="ln" [(ngModel)]="f.lastName" required /></label>
            <label class="field"><span>Rol</span><select name="r" [(ngModel)]="f.role">@for (r of roleList; track r[0]) {<option [value]="r[0]">{{ r[1] }}</option>}</select></label>
            <label class="field"><span>Especialidad</span><input name="sp" [(ngModel)]="f.specialty" /></label>
            <label class="field"><span>Correo (usuario)</span><input name="em" type="email" [(ngModel)]="f.email" required /></label>
            <label class="field"><span>{{ f.id ? 'Nueva contraseña (opcional)' : 'Contraseña' }}</span><input name="pw" type="password" [(ngModel)]="f.password" autocomplete="new-password" /></label>
            <label class="field"><span>DNI</span><input name="dn" [(ngModel)]="f.docNumber" /></label>
            <label class="field"><span>Color en la agenda</span><input name="c" type="color" [(ngModel)]="f.color" /></label>
            @if (f.id) { <label class="check wide"><input name="ac" type="checkbox" [(ngModel)]="f.active" /> Puede ingresar al sistema</label> }
          </div>
          <h3>Horario de atención</h3>
          <div class="blocks">
            @for (b of f.schedules; track $index; let i = $index) {
              <div class="block">
                <select [name]="'d' + i" [(ngModel)]="b.weekday">@for (d of days; track $index) {<option [ngValue]="$index">{{ d }}</option>}</select>
                <input [name]="'s' + i" type="time" [(ngModel)]="b.startTime" />
                <input [name]="'e' + i" type="time" [(ngModel)]="b.endTime" />
                <button class="x" type="button" (click)="f.schedules.splice(i, 1)" aria-label="Quitar">✕</button>
              </div>
            }
            <button class="btn ghost sm" type="button" (click)="f.schedules.push({ weekday: 1, startTime: '09:00', endTime: '13:00' })">Agregar turno</button>
          </div>
          @if (error()) { <p class="error-text">{{ error() }}</p> }
          <footer><button class="btn" type="submit">Guardar</button></footer>
        </form>
      </div>
    }
  `,
  styles: `
    .check { display: flex; gap: 0.4rem; align-items: center; color: var(--slate); font-size: 0.9rem; }
    .check input { width: auto; }
    .dot { display: inline-block; width: 0.65rem; height: 0.65rem; border-radius: 50%; margin-right: 0.5rem; }
    tr.off { opacity: 0.55; }
    h3 { font-size: 1rem; }
    .blocks { display: grid; gap: 0.4rem; justify-items: start; }
    .block { display: grid; grid-template-columns: 5rem 1fr 1fr auto; gap: 0.4rem; width: 100%; align-items: center; }
    input[type=color] { height: 2.6rem; padding: 0.2rem; }
    .sheet { overflow-x: auto; }
  `,
})
export class StaffPage implements OnInit {
  private readonly api = inject(Api);
  readonly list = signal<Staff[]>([]);
  readonly form = signal<(Partial<Staff> & { password?: string; schedules: Block[] }) | null>(null);
  readonly error = signal('');
  all = false;
  readonly roles = ROLES;
  readonly roleList = Object.entries(ROLES);
  readonly days = DAYS;

  ngOnInit() {
    void this.load();
  }
  async load() {
    this.list.set(await this.api.get<Staff[]>('staff', { all: this.all }));
  }

  summary(blocks: Block[]) {
    if (!blocks.length) return '—';
    const days = [...new Set(blocks.map((b) => b.weekday))].sort().map((d) => DAYS[d]);
    return `${days.join(', ')}`;
  }

  edit(s: Staff | null) {
    this.error.set('');
    this.form.set(s ? { ...s, password: '', schedules: s.schedules.map((b) => ({ ...b })) } : { firstName: '', lastName: '', email: '', role: 'DENTIST', color: '#3b6fd8', password: '', schedules: [] });
  }

  async save() {
    const f = this.form()!;
    const body = {
      firstName: f.firstName, lastName: f.lastName, email: f.email, role: f.role, color: f.color,
      specialty: f.specialty || undefined, docNumber: f.docNumber || undefined, password: f.password || undefined,
      schedules: f.schedules, ...(f.id ? { active: f.active } : {}),
    };
    try {
      if (f.id) await this.api.patch(`staff/${f.id}`, body);
      else await this.api.post('staff', body);
      this.form.set(null);
      await this.load();
    } catch (e) {
      this.error.set(errorMessage(e));
    }
  }
}
