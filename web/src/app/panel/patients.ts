import { Component, effect, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Auth } from '../core/auth';
import { Api, type PatientRow } from '../core/api';
import { age, dmy, errorMessage, toLima } from '../core/format';
import { Avatar } from '../ui/avatar';
import { Icon } from '../ui/icon';
import { Modal } from '../ui/modal';

/** Pacientes en tarjetas con foto (o en lista compacta), búsqueda y alta. */
@Component({
  selector: 'app-patients',
  imports: [FormsModule, RouterLink, Avatar, Icon, Modal],
  template: `
    <div class="page">
      <div class="page-head">
        <div>
          <h1>{{ mine() ? 'Mis pacientes' : 'Pacientes' }}</h1>
          <p>{{ total() }} {{ mine() ? 'atendidos o citados contigo' : 'registrados' }}</p>
        </div>
        @if (auth.can('patients.edit')) { <button class="btn" type="button" (click)="creating.set(true)"><app-icon name="user-plus" [size]="16" /> Nuevo paciente</button> }
      </div>

      <div class="toolbar sheet">
        <div class="search">
          <app-icon name="search" [size]="16" />
          <input type="search" [(ngModel)]="q" (ngModelChange)="search()" placeholder="Buscar por nombre, DNI o celular" aria-label="Buscar paciente" />
        </div>
        @if (isDentist) {
          <div class="seg" role="tablist" aria-label="Ver">
            <button type="button" role="tab" [class.on]="mine()" (click)="setMine(true)">Míos</button>
            <button type="button" role="tab" [class.on]="!mine()" (click)="setMine(false)">Todos</button>
          </div>
        }
        <div class="seg" role="tablist" aria-label="Vista">
          <button type="button" role="tab" [class.on]="view() === 'cards'" (click)="view.set('cards')" title="Tarjetas"><app-icon name="grid" [size]="15" /><span class="lbl">Tarjetas</span></button>
          <button type="button" role="tab" [class.on]="view() === 'list'" (click)="view.set('list')" title="Lista"><app-icon name="list" [size]="15" /><span class="lbl">Lista</span></button>
        </div>
      </div>

      @if (view() === 'cards') {
        <ul class="cards">
          @for (p of items(); track p.id) {
            <li>
              <a class="card" [routerLink]="[p.id]">
                <div class="photo"><app-avatar [patientId]="p.id" [photo]="p.hasPhoto" [first]="p.firstName" [last]="p.lastName" [size]="76" /></div>
                <div class="who">
                  <strong>{{ p.firstName }} {{ p.lastName }}</strong>
                  <span class="doc"><app-icon name="card" [size]="13" /> {{ p.docType }} {{ p.docNumber }}</span>
                  @if (meta(p); as m) { <span class="meta">{{ m }}</span> }
                </div>
                <!-- Siempre ocupa su fila, así las cifras quedan alineadas entre tarjetas vecinas. -->
                @if (p.allergies) { <span class="allergy" [title]="'Alergias: ' + p.allergies"><app-icon name="shield" [size]="13" /> {{ p.allergies }}</span> }
                @else { <span class="allergy none"><app-icon name="shield-ok" [size]="13" /> Sin alergias registradas</span> }
                <dl>
                  <div><dt>Visitas</dt><dd>{{ p.visits ?? 0 }}</dd></div>
                  <div><dt>Última</dt><dd>{{ p.lastVisit ? dmy(p.lastVisit) : '—' }}</dd></div>
                  <div><dt>Próxima</dt><dd [class.soon]="p.nextVisit">{{ p.nextVisit ? short(p.nextVisit) : '—' }}</dd></div>
                </dl>
                <span class="contact">
                  @if (p.phone) { <span><app-icon name="phone" [size]="13" /> {{ p.phone }}</span> }
                  @if (p.email) { <span class="em"><app-icon name="mail" [size]="13" /> {{ p.email }}</span> }
                </span>
              </a>
            </li>
          } @empty {
            <li class="empty"><app-icon name="users" [size]="28" /> Nadie coincide con “{{ q }}”. Revisa el DNI o regístralo como paciente nuevo.</li>
          }
        </ul>
      } @else {
        <div class="sheet table">
          <table class="data">
            <thead><tr><th>Paciente</th><th>Documento</th><th class="hide-sm">Celular</th><th class="hide-sm">Última visita</th><th class="hide-sm">Próxima</th></tr></thead>
            <tbody>
              @for (p of items(); track p.id) {
                <tr class="link" [routerLink]="[p.id]">
                  <td><span class="row-who"><app-avatar [patientId]="p.id" [photo]="p.hasPhoto" [first]="p.firstName" [last]="p.lastName" [size]="34" /><b>{{ p.lastName }}, {{ p.firstName }}</b>@if (p.allergies) { <app-icon class="al" name="shield" [size]="14" [attr.title]="'Alergias: ' + p.allergies" /> }</span></td>
                  <td>{{ p.docNumber }}</td>
                  <td class="hide-sm">{{ p.phone ?? '—' }}</td>
                  <td class="hide-sm">{{ p.lastVisit ? dmy(p.lastVisit) : '—' }}</td>
                  <td class="hide-sm">{{ p.nextVisit ? short(p.nextVisit) : '—' }}</td>
                </tr>
              } @empty {
                <tr><td colspan="5" class="empty">Nadie coincide con “{{ q }}”.</td></tr>
              }
            </tbody>
          </table>
        </div>
      }
      @if (total() > items().length) {
        <div class="more"><button class="btn ghost" type="button" (click)="more()">Ver más ({{ total() - items().length }})</button></div>
      }
    </div>

    @if (creating()) {
      <app-modal title="Nuevo paciente" subtitle="Datos del documento y de contacto" (closed)="creating.set(false)">
        <form id="np" class="form-grid" (ngSubmit)="create()">
          <label class="field"><span>Tipo de documento</span>
            <select name="dt" [(ngModel)]="np.docType"><option value="DNI">DNI</option><option value="CE">Carné de extranjería</option><option value="PASSPORT">Pasaporte</option></select>
          </label>
          <label class="field"><span>Número *</span><input name="dn" [(ngModel)]="np.docNumber" required /></label>
          <label class="field"><span>Nombres *</span><input name="fn" [(ngModel)]="np.firstName" required /></label>
          <label class="field"><span>Apellidos *</span><input name="ln" [(ngModel)]="np.lastName" required /></label>
          <label class="field"><span>Celular</span><input name="ph" [(ngModel)]="np.phone" inputmode="tel" /></label>
          <label class="field"><span>Fecha de nacimiento</span><input name="bd" type="date" [(ngModel)]="np.birthDate" /></label>
          <label class="field wide"><span>Correo</span><input name="em" type="email" [(ngModel)]="np.email" /></label>
          <label class="field wide"><span>Alergias</span><input name="al" [(ngModel)]="np.allergies" placeholder="Penicilina, látex, anestesia…" /></label>
          @if (error()) { <p class="error-text wide">{{ error() }}</p> }
        </form>
        <ng-container modal-foot>
          <button class="btn ghost" type="button" (click)="creating.set(false)">Cancelar</button>
          <button class="btn" type="submit" form="np"><app-icon name="save" [size]="16" /> Registrar paciente</button>
        </ng-container>
      </app-modal>
    }
  `,
  styles: `
    .toolbar { display: flex; flex-wrap: wrap; gap: 0.6rem; align-items: center; padding: 0.7rem 0.9rem; margin-bottom: 1rem; }
    .search { flex: 1 1 260px; display: flex; align-items: center; gap: 0.5rem; border: 1.5px solid var(--line); border-radius: var(--r-sm); padding: 0 0.75rem; color: var(--slate); background: var(--white); }
    .search:focus-within { border-color: var(--ink); }
    .search input { border: 0; padding: 0.55rem 0; } .search input:focus { outline: none; }
    .seg { display: inline-flex; background: var(--porcelain); border-radius: var(--r-pill); padding: 3px; }
    .seg button { all: unset; cursor: pointer; display: inline-flex; align-items: center; gap: 0.35rem; padding: 0.4rem 0.85rem; border-radius: var(--r-pill); font-weight: 600; font-size: 0.86rem; color: var(--slate); }
    .seg button.on { background: var(--white); color: var(--ink); box-shadow: 0 1px 3px rgb(25 33 79 / 0.15); }
    @media (max-width: 520px) { .seg .lbl { display: none; } }

    .cards { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 270px), 1fr)); gap: 0.9rem; }
    .card {
      display: grid; grid-template-columns: auto 1fr; gap: 0.75rem 0.9rem; align-content: start; height: 100%; box-sizing: border-box;
      background: var(--white); border: 1px solid var(--line); border-radius: var(--r-md); padding: 1rem; text-decoration: none; color: inherit;
      transition: border-color 0.15s, transform 0.15s, box-shadow 0.15s;
    }
    .card:hover, .card:focus-visible { border-color: var(--ink); transform: translateY(-2px); box-shadow: 0 12px 24px -16px rgb(25 33 79 / 0.5); }
    .photo app-avatar { --radius: 14px; box-shadow: 0 0 0 3px var(--white), 0 0 0 4px var(--line); }
    .who { display: grid; align-content: center; min-width: 0; gap: 0.1rem; }
    .who strong { font: 650 1.02rem/1.25 var(--display); color: var(--ink); }
    .doc, .meta { font-size: 0.8rem; color: var(--slate); display: inline-flex; align-items: center; gap: 0.3rem; font-variant-numeric: tabular-nums; }
    .allergy { grid-column: 1 / -1; display: flex; align-items: center; gap: 0.35rem; font-size: 0.78rem; font-weight: 600; color: var(--bad); background: var(--bad-soft); border-radius: var(--r-sm); padding: 0.3rem 0.55rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .allergy.none { color: var(--slate); background: var(--porcelain); font-weight: 500; }
    dl { grid-column: 1 / -1; display: grid; grid-template-columns: 0.7fr 1fr 1fr; gap: 0.5rem; margin: 0; padding: 0.65rem 0 0; border-top: 1px solid var(--line); }
    dt { font-size: 0.7rem; color: var(--slate); text-transform: uppercase; letter-spacing: 0.05em; }
    dd { margin: 0; font-weight: 600; font-size: 0.86rem; color: var(--text); font-variant-numeric: tabular-nums; }
    dd.soon { color: #1b64be; }
    .contact { grid-column: 1 / -1; display: flex; flex-wrap: wrap; gap: 0.25rem 0.9rem; font-size: 0.8rem; color: var(--slate); min-width: 0; }
    .contact span { display: inline-flex; align-items: center; gap: 0.3rem; min-width: 0; }
    .contact .em { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 100%; }
    .empty { grid-column: 1 / -1; display: grid; justify-items: center; gap: 0.5rem; padding: 3rem 1rem; color: var(--slate); text-align: center; }

    .table { overflow-x: auto; padding: 0.5rem 1rem; }
    .row-who { display: flex; align-items: center; gap: 0.65rem; } .al { color: var(--bad); }
    @media (max-width: 640px) { .hide-sm { display: none; } }
    .more { display: flex; justify-content: center; padding-top: 1.25rem; }
  `,
})
export class PatientsPage implements OnInit {
  private readonly api = inject(Api);
  private readonly router = inject(Router);
  protected readonly auth = inject(Auth);
  protected readonly isDentist = this.auth.user()?.role === 'DENTIST';
  readonly mine = signal(this.isDentist);
  readonly view = signal<'cards' | 'list'>((localStorage.getItem('pacientes.vista') as 'cards' | 'list') ?? 'cards');
  readonly items = signal<PatientRow[]>([]);
  readonly total = signal(0);
  readonly creating = signal(false);
  readonly error = signal('');
  q = '';
  page = 1;
  np = { docType: 'DNI', docNumber: '', firstName: '', lastName: '', phone: '', birthDate: '', email: '', allergies: '' };
  private timer?: ReturnType<typeof setTimeout>;
  protected readonly age = age;
  protected readonly dmy = dmy;

  constructor() {
    effect(() => localStorage.setItem('pacientes.vista', this.view()));
  }

  ngOnInit() { void this.load(); }

  meta(p: PatientRow) {
    const a = age(p.birthDate);
    const sex = p.sex === 'F' ? 'Mujer' : p.sex === 'M' ? 'Hombre' : p.sex === 'X' ? 'Otro' : '';
    return [a !== null ? `${a} años` : '', sex].filter(Boolean).join(' · ');
  }
  short(iso: string) { const t = toLima(iso); return `${dmy(iso).slice(0, 5)} ${t.time}`; }

  setMine(v: boolean) { this.mine.set(v); this.page = 1; void this.load(); }

  search() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => { this.page = 1; void this.load(); }, 250);
  }

  async load(append = false) {
    const r = await this.api.get<{ total: number; items: PatientRow[] }>('patients', { q: this.q, page: this.page, size: 24, mine: this.mine() ? 1 : undefined });
    this.total.set(r.total);
    this.items.set(append ? [...this.items(), ...r.items] : r.items);
  }

  more() { this.page++; void this.load(true); }

  async create() {
    this.error.set('');
    try {
      const body = Object.fromEntries(Object.entries(this.np).filter(([, v]) => v !== ''));
      const p = await this.api.post<PatientRow>('patients', body);
      this.router.navigate(['/panel/pacientes', p.id]);
    } catch (e) {
      this.error.set(errorMessage(e));
    }
  }
}
