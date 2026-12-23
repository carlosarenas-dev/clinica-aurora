import { Component, computed, inject, input, OnDestroy, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { DomSanitizer, type SafeResourceUrl } from '@angular/platform-browser';
import { firstValueFrom } from 'rxjs';
import { Api, type ClinicalNote, type Dentist, type Patient, type PatientFile, type Service, type ToothRecord } from '../core/api';
import { Auth } from '../core/auth';
import { age, dmy, errorMessage, initials, money, toLima } from '../core/format';
import { Avatar, PhotoCache } from '../ui/avatar';
import { Icon } from '../ui/icon';
import { Modal } from '../ui/modal';
import { Notify } from '../ui/toast';
import { AppointmentModal, type DrawerStart } from './appointment-modal';
import { Odontogram } from './odontogram';
import { APPT, APPT_COLOR, APPT_ICON, FILE_CAT } from './status';

type Side = 'historia' | 'citas' | 'odontograma' | 'archivos';
type Cat = PatientFile['category'];

/**
 * Ficha del paciente en una sola pantalla: a la izquierda los datos (editables, con Guardar), a la derecha
 * historia clínica, todas sus citas, odontograma y su carpeta de archivos (radiografías, fotos, documentos).
 * No emite comprobantes: eso se hace desde Caja.
 */
@Component({
  selector: 'app-patient',
  imports: [FormsModule, RouterLink, Odontogram, AppointmentModal, Icon, Modal, Avatar],
  template: `
    @if (p(); as p) {
      <div class="page">
        <a routerLink="/panel/pacientes" class="back"><app-icon name="prev" [size]="16" /> Pacientes</a>

        <!-- Cabecera -->
        <header class="hero sheet">
          <div class="pic">
            <app-avatar [patientId]="p.id" [photo]="p.photo" [first]="p.firstName" [last]="p.lastName" [size]="88" />
            @if (canEdit) { <label class="pic-btn" title="Cambiar foto"><app-icon name="image" [size]="15" /><input type="file" accept="image/png,image/jpeg,image/webp" (change)="setPhoto($event)" hidden /></label> }
            @if (p.photo && canEdit) { <button type="button" class="pic-x" title="Quitar foto" (click)="removePhoto()"><app-icon name="x" [size]="13" /></button> }
          </div>
          <div class="id">
            <h1>{{ p.firstName }} {{ p.lastName }}</h1>
            <p>
              <span><app-icon name="card" [size]="14" /> {{ p.docType }} {{ p.docNumber }}</span>
              @if (age(p.birthDate) !== null) { <span><app-icon name="user" [size]="14" /> {{ age(p.birthDate) }} años</span> }
              @if (p.phone) { <a [href]="wa(p.phone)" target="_blank" rel="noopener"><app-icon name="phone" [size]="14" /> {{ p.phone }}</a> }
              @if (p.email) { <a [href]="'mailto:' + p.email"><app-icon name="mail" [size]="14" /> {{ p.email }}</a> }
            </p>
          </div>
          <ul class="nums">
            <li><strong>{{ stats().done }}</strong><span>atendidas</span></li>
            <li><strong>{{ stats().upcoming }}</strong><span>próximas</span></li>
            <li><strong>{{ files().length }}</strong><span>archivos</span></li>
            <li><strong>{{ stats().last ?? '—' }}</strong><span>última visita</span></li>
          </ul>
          @if (auth.can('agenda.book')) { <button class="btn" type="button" (click)="drawer.set({ patient: p })"><app-icon name="plus" [size]="16" /> Agendar cita</button> }
        </header>

        @if (p.allergies) {
          <p class="alert bad"><app-icon name="shield" [size]="18" /> <b>Alergias / condiciones:</b> {{ p.allergies }}</p>
        }
        @if (next(); as n) {
          <p class="alert info"><app-icon name="cal-check" [size]="18" /> Próxima cita: <b>{{ when(n.startsAt) }}</b> · {{ n.service?.name ?? 'Consulta' }} con {{ n.dentist.firstName }} {{ n.dentist.lastName }}
            <button type="button" class="link-btn" (click)="drawer.set({ id: n.id })">Ver</button></p>
        }

        <div class="split">
          <!-- Datos -->
          <form class="sheet data" (ngSubmit)="saveData()" #f="ngForm">
            <div class="sh"><h2><app-icon name="user" /> Datos del paciente</h2>@if (dirty()) { <span class="unsaved">Sin guardar</span> }</div>
            <fieldset class="form-grid" [disabled]="!canEdit" (input)="dirty.set(true)" (change)="dirty.set(true)">
              <label class="field"><span>Nombres</span><input name="fn" [(ngModel)]="edit.firstName" required /></label>
              <label class="field"><span>Apellidos</span><input name="ln" [(ngModel)]="edit.lastName" required /></label>
              <label class="field"><span>Celular (WhatsApp)</span><input name="ph" [(ngModel)]="edit.phone" inputmode="tel" /></label>
              <label class="field"><span>Correo</span><input name="em" type="email" [(ngModel)]="edit.email" /></label>
              <label class="field"><span>Nacimiento</span><input name="bd" type="date" [(ngModel)]="edit.birthDate" /></label>
              <label class="field"><span>Sexo</span><select name="sx" [(ngModel)]="edit.sex"><option [ngValue]="undefined">—</option><option value="F">Femenino</option><option value="M">Masculino</option><option value="X">Otro</option></select></label>
              <label class="field wide"><span>Dirección</span><input name="ad" [(ngModel)]="edit.address" /></label>
              <label class="field wide"><span>Alergias o condiciones</span><input name="al" [(ngModel)]="edit.allergies" placeholder="Penicilina, látex, hipertensión…" /></label>
              <label class="field wide"><span>Antecedentes médicos</span><textarea name="mn" [(ngModel)]="edit.medicalNotes" rows="4"></textarea></label>
            </fieldset>
            <div class="foot">
              <span class="muted small">Paciente desde {{ dmy(p.createdAt) }}</span>
              @if (canEdit) {
              <button class="btn ghost sm" type="button" [disabled]="!dirty()" (click)="reset()"><app-icon name="undo" [size]="14" /> Descartar</button>
              <button class="btn" type="submit" [disabled]="!dirty() || saving()"><app-icon name="save" [size]="16" /> Guardar</button>
              } @else {
                <span class="ro"><app-icon name="lock" [size]="13" /> Solo lectura</span>
              }
            </div>
          </form>

          <!-- Panel derecho -->
          <section class="sheet right">
            <div class="tabs" role="tablist">
              @for (t of tabs(); track t.id) {
                <button type="button" role="tab" [class.on]="side() === t.id" [attr.aria-selected]="side() === t.id" (click)="openSide(t.id)"><app-icon [name]="t.icon" [size]="15" /> {{ t.label }}</button>
              }
            </div>

            @switch (side()) {
              @case ('historia') {
                <form class="note-form" (ngSubmit)="addNote()">
                  <div class="form-grid">
                    <label class="field"><span>Motivo o procedimiento</span><input name="t" [(ngModel)]="note.title" placeholder="Curación pieza 16" /></label>
                    <label class="field"><span>Piezas</span><input name="th" [(ngModel)]="note.teeth" placeholder="16, 17" /></label>
                    <label class="field wide"><span>Evolución</span><textarea name="b" [(ngModel)]="note.body" rows="2" placeholder="Qué se hizo, indicaciones, próximo control…"></textarea></label>
                  </div>
                  <button class="btn sm" type="submit" [disabled]="!note.title || !note.body"><app-icon name="plus" [size]="14" /> Agregar a la historia</button>
                </form>
                <ol class="timeline">
                  @for (n of notes(); track n.id) {
                    <li>
                      <span class="tdot"></span>
                      <div>
                        <time>{{ stamp(n.date) }}</time>
                        <h3>{{ n.title }}@if (n.teeth) { <span class="pill">piezas {{ n.teeth }}</span>}</h3>
                        <p>{{ n.body }}</p>
                        <small class="muted">Dr(a). {{ n.author.firstName }} {{ n.author.lastName }}</small>
                      </div>
                    </li>
                  } @empty { <li class="empty"><app-icon name="file" [size]="26" /> La historia clínica está vacía.</li> }
                </ol>
              }
              @case ('citas') {
                <ul class="appts">
                  @for (a of p.appointments; track a.id) {
                    <li>
                      <button type="button" (click)="drawer.set({ id: a.id })" [style.--c]="color[a.status]">
                        <span class="d"><b>{{ dmy(a.startsAt) }}</b><small>{{ time(a.startsAt) }}</small></span>
                        <span class="w"><strong>{{ a.service?.name ?? 'Consulta' }}</strong><small><i [style.background]="a.dentist.color"></i>{{ a.dentist.firstName }} {{ a.dentist.lastName }}@if (a.paidAt) { · pagó {{ money(a.paidAmount!) }}}</small></span>
                        <span class="status" [class]="appt[a.status].tone"><app-icon [name]="icon[a.status]" [size]="12" /> {{ appt[a.status].label }}</span>
                      </button>
                    </li>
                  } @empty { <li class="empty"><app-icon name="calendar" [size]="26" /> Sin citas todavía.</li> }
                </ul>
              }
              @case ('odontograma') {
                <app-odontogram [records]="teeth()" (change)="setTooth($event)" />
              }
              @case ('archivos') {
                <div class="drop" [class.over]="over()" (dragover)="$event.preventDefault(); over.set(true)" (dragleave)="over.set(false)" (drop)="onDrop($event)">
                  <app-icon name="upload" [size]="26" />
                  <p><b>Arrastra aquí radiografías, fotos o PDF</b> o</p>
                  <label class="btn ghost sm"><app-icon name="folder" [size]="14" /> Elegir archivos<input type="file" multiple accept="image/*,application/pdf" (change)="onPick($event)" hidden /></label>
                  <div class="up-opts">
                    <label class="field"><span>Tipo</span><select [(ngModel)]="upCat">@for (c of cats; track c[0]) { <option [value]="c[0]">{{ c[1] }}</option> }</select></label>
                    <label class="field"><span>Nota (opcional)</span><input [(ngModel)]="upNote" placeholder="Panorámica inicial, pieza 36…" /></label>
                  </div>
                  @if (uploading()) { <p class="muted">Subiendo {{ uploading() }}…</p> }
                </div>
                <div class="chips">
                  <button type="button" [class.on]="!catFilter()" (click)="catFilter.set(null)">Todos <b>{{ files().length }}</b></button>
                  @for (c of cats; track c[0]) {
                    @if (countCat(c[0])) { <button type="button" [class.on]="catFilter() === c[0]" (click)="catFilter.set(c[0])">{{ c[1] }} <b>{{ countCat(c[0]) }}</b></button> }
                  }
                </div>
                <ul class="files">
                  @for (f of shownFiles(); track f.id) {
                    <li>
                      <button type="button" class="thumb" (click)="preview(f)" [attr.aria-label]="'Ver ' + f.name">
                        @if (thumbs()[f.id]; as src) { <img [src]="src" alt="" /> } @else { <app-icon [name]="f.mime === 'application/pdf' ? 'file' : 'image'" [size]="30" /> }
                      </button>
                      <div class="meta">
                        <strong [title]="f.name">{{ f.name }}</strong>
                        <span class="pill">{{ cat(f.category) }}</span>
                        <small>{{ dmy(f.createdAt) }} · {{ size(f.size) }}@if (f.uploadedBy) { · {{ f.uploadedBy.firstName }}}</small>
                        @if (f.note) { <small class="note">{{ f.note }}</small> }
                      </div>
                      <div class="fa">
                        <button type="button" class="icon-btn" title="Descargar" (click)="download(f)"><app-icon name="download" [size]="15" /></button>
                        <button type="button" class="icon-btn danger" title="Eliminar" (click)="remove(f)"><app-icon name="trash" [size]="15" /></button>
                      </div>
                    </li>
                  } @empty { <li class="empty"><app-icon name="folder" [size]="26" /> La carpeta está vacía.</li> }
                </ul>
              }
            }
          </section>
        </div>
      </div>

      @if (drawer(); as start) {
        <app-appointment-modal [start]="start" [services]="services()" [dentists]="dentists()" (closed)="drawer.set(null); $event && load()" />
      }
      @if (viewing(); as v) {
        <app-modal [title]="v.file.name" [subtitle]="cat(v.file.category) + ' · ' + dmy(v.file.createdAt)" size="lg" (closed)="closePreview()">
          @if (v.file.mime === 'application/pdf') {
            <iframe class="pdf" [src]="v.safe" title="Documento"></iframe>
          } @else {
            <img class="full" [src]="v.url" [alt]="v.file.name" />
          }
          @if (v.file.note) { <p class="muted">{{ v.file.note }}</p> }
          <ng-container modal-foot>
            <button class="btn ghost" type="button" (click)="download(v.file)"><app-icon name="download" [size]="16" /> Descargar</button>
            <button class="btn" type="button" (click)="closePreview()">Cerrar</button>
          </ng-container>
        </app-modal>
      }
    }
  `,
  styles: `
    .back { font-size: 0.88rem; color: var(--slate); text-decoration: none; display: inline-flex; align-items: center; gap: 0.2rem; margin-bottom: 0.6rem; }
    .back:hover { color: var(--ink); }
    .hero { display: flex; align-items: center; gap: 1.1rem; flex-wrap: wrap; margin-bottom: 1rem; }
    .pic { position: relative; flex-shrink: 0; }
    .pic app-avatar { --radius: 18px; box-shadow: 0 0 0 3px var(--white), 0 0 0 4px var(--line); }
    .pic-btn, .pic-x { position: absolute; width: 1.9rem; height: 1.9rem; border-radius: 50%; display: grid; place-items: center; cursor: pointer; border: 2px solid var(--white); }
    .pic-btn { right: -0.5rem; bottom: -0.5rem; background: var(--ink); color: var(--white); }
    .pic-x { right: -0.5rem; top: -0.5rem; background: var(--white); color: var(--bad); border-color: var(--line); padding: 0; width: 1.6rem; height: 1.6rem; }
    .pic-btn:hover { background: var(--gum); }
    .id { flex: 1; min-width: 14rem; } .id h1 { font-size: 1.6rem; }
    .id p { display: flex; flex-wrap: wrap; gap: 0.3rem 1rem; margin: 0.25rem 0 0; color: var(--slate); font-size: 0.9rem; }
    .id p > * { display: inline-flex; align-items: center; gap: 0.3rem; } .id a { color: var(--ink); text-decoration: none; } .id a:hover { text-decoration: underline; }
    .nums { list-style: none; margin: 0; padding: 0; display: flex; gap: 1.4rem; }
    .hero > .btn { margin-left: auto; }
    @media (max-width: 1000px) {
      /* Tablet y celular: cifras en una franja propia a todo el ancho y el botón al lado, sin huecos. */
      .nums { order: 3; flex: 1 1 auto; justify-content: space-around; border-top: 1px solid var(--line); padding-top: 0.85rem; }
      .hero > .btn { order: 4; align-self: center; }
    }
    @media (max-width: 560px) { .hero > .btn { flex: 1 1 100%; justify-content: center; } .nums { gap: 0.6rem; } }
    .nums li { display: grid; text-align: center; } .nums strong { font: 650 1.2rem var(--display); color: var(--ink); } .nums span { font-size: 0.74rem; color: var(--slate); }
    @media (max-width: 700px) { .nums { width: 100%; justify-content: space-between; } .hero > .btn { width: 100%; justify-content: center; } }
    .alert { display: flex; align-items: center; flex-wrap: wrap; gap: 0.5rem; padding: 0.65rem 0.9rem; border-radius: var(--r-sm); margin: 0 0 0.75rem; font-size: 0.92rem; }
    .alert.bad { background: var(--bad-soft); color: var(--bad); } .alert.info { background: #e3eefc; color: #164f96; }
    .link-btn { all: unset; cursor: pointer; font-weight: 600; text-decoration: underline; margin-left: auto; }
    .split { display: grid; grid-template-columns: minmax(300px, 0.85fr) minmax(0, 1.6fr); gap: 1.25rem; align-items: start; }
    @media (max-width: 1050px) { .split { grid-template-columns: 1fr; } }
    .data { position: sticky; top: 1rem; display: grid; gap: 1rem; }
    @media (max-width: 1050px) { .data { position: static; } }
    .sh { display: flex; justify-content: space-between; align-items: center; } .sh h2 { font-size: 1.05rem; display: flex; gap: 0.45rem; align-items: center; } .sh h2 app-icon { color: var(--gum); }
    .unsaved { font-size: 0.75rem; font-weight: 600; color: #8a5a10; background: var(--warn-soft); border-radius: var(--r-pill); padding: 0.15rem 0.6rem; }
    .data .form-grid { grid-template-columns: 1fr 1fr; }
    .foot { display: flex; align-items: center; gap: 0.5rem; border-top: 1px solid var(--line); padding-top: 0.9rem; }
    @media (max-width: 560px) { .foot { flex-wrap: wrap; } .foot .muted { flex: 1 1 100%; } .foot .btn:last-child { flex: 1; justify-content: center; } }
    .foot .muted { margin-right: auto; line-height: 1.3; } .small { font-size: 0.8rem; }
    fieldset.form-grid { border: 0; margin: 0; padding: 0; min-width: 0; }
    fieldset:disabled input, fieldset:disabled select, fieldset:disabled textarea { background: var(--porcelain); color: var(--text); }
    .ro { display: inline-flex; align-items: center; gap: 0.3rem; font-size: 0.82rem; color: var(--slate); }
    .right { min-width: 0; }
    .tabs { margin-bottom: 1rem; overflow-x: auto; flex-wrap: nowrap; scrollbar-width: none; } .tabs button { display: inline-flex; align-items: center; gap: 0.35rem; flex-shrink: 0; white-space: nowrap; }
    .note-form { display: grid; gap: 0.6rem; padding: 0.9rem; background: var(--porcelain); border-radius: var(--r-md); margin-bottom: 1.25rem; } .note-form .btn { justify-self: end; }
    .timeline { max-height: 40rem; overflow-y: auto; list-style: none; padding: 0 0 0 0.4rem; margin: 0; display: grid; gap: 0.2rem; border-left: 2px solid var(--line); margin-left: 0.4rem; }
    .timeline li:not(.empty) { display: grid; grid-template-columns: 0 1fr; gap: 1rem; padding: 0.5rem 0 0.8rem; }
    .tdot { width: 12px; height: 12px; border-radius: 50%; background: var(--gum); box-shadow: 0 0 0 3px var(--white); margin: 0.3rem 0 0 -1.15rem; }
    .timeline time { font-size: 0.78rem; color: var(--slate); } .timeline h3 { font-size: 1rem; margin: 0.1rem 0 0.2rem; } .timeline p { white-space: pre-line; margin: 0 0 0.2rem; }
    .pill { font: 500 0.72rem var(--body); background: var(--porcelain); color: var(--slate); padding: 0.1rem 0.5rem; border-radius: var(--r-pill); margin-left: 0.35rem; white-space: nowrap; }
    .empty { display: grid; justify-items: center; gap: 0.4rem; padding: 2rem; color: var(--slate); list-style: none; border: 0 !important; }
    .appts { list-style: none; margin: 0; padding: 0; display: grid; gap: 0.4rem; max-height: 38rem; overflow-y: auto; }
    .appts button { all: unset; box-sizing: border-box; width: 100%; cursor: pointer; display: grid; grid-template-columns: 6rem 1fr auto; gap: 0.75rem; align-items: center; padding: 0.6rem 0.8rem; border: 1px solid var(--line); border-left: 4px solid var(--c); border-radius: 10px; }
    .appts button:hover { background: var(--porcelain); }
    .appts .d, .appts .w { display: grid; min-width: 0; } .appts b { font-variant-numeric: tabular-nums; } .appts small { color: var(--slate); font-size: 0.8rem; display: flex; align-items: center; gap: 0.3rem; }
    .appts i { width: 7px; height: 7px; border-radius: 50%; } .appts .status { display: inline-flex; gap: 0.25rem; align-items: center; }
    @media (max-width: 560px) { .appts button { grid-template-columns: 1fr auto; } .appts .w { grid-column: 1 / -1; grid-row: 2; } }
    .drop { border: 2px dashed var(--line); border-radius: var(--r-md); padding: 1.25rem; display: grid; justify-items: center; gap: 0.5rem; text-align: center; color: var(--slate); transition: border-color 0.15s, background 0.15s; }
    .drop.over { border-color: var(--gum); background: var(--gum-soft); }
    .drop p { margin: 0; } .drop b { color: var(--ink); }
    .up-opts { display: grid; grid-template-columns: 12rem 1fr; gap: 0.6rem; width: 100%; max-width: 34rem; text-align: left; margin-top: 0.3rem; }
    @media (max-width: 560px) { .up-opts { grid-template-columns: 1fr; } }
    .chips { display: flex; flex-wrap: wrap; gap: 0.35rem; margin: 1rem 0 0.75rem; }
    .chips button { all: unset; cursor: pointer; font-size: 0.82rem; padding: 0.3rem 0.75rem; border-radius: var(--r-pill); border: 1.5px solid var(--line); color: var(--text); }
    .chips button.on { background: var(--ink); color: var(--white); border-color: var(--ink); } .chips b { margin-left: 0.2rem; }
    .files { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 0.75rem; }
    .files li:not(.empty) { border: 1px solid var(--line); border-radius: var(--r-md); overflow: hidden; display: grid; grid-template-rows: auto 1fr auto; background: var(--white); }
    .files li.empty { grid-column: 1 / -1; }
    .thumb { all: unset; cursor: zoom-in; height: 130px; background: #1d2240; display: grid; place-items: center; color: #9aa1bd; overflow: hidden; }
    .thumb img { width: 100%; height: 100%; object-fit: cover; }
    .meta { padding: 0.6rem 0.75rem 0.2rem; display: grid; gap: 0.2rem; min-width: 0; }
    .meta strong { font-size: 0.88rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .meta .pill { margin: 0; justify-self: start; } .meta small { color: var(--slate); font-size: 0.75rem; } .meta .note { color: var(--text); }
    .fa { display: flex; justify-content: flex-end; gap: 0.3rem; padding: 0.4rem 0.6rem 0.6rem; }
    .icon-btn { all: unset; cursor: pointer; width: 1.9rem; height: 1.9rem; border-radius: 50%; display: grid; place-items: center; border: 1.5px solid var(--line); color: var(--ink); }
    .icon-btn:hover { border-color: var(--ink); } .icon-btn.danger { color: var(--bad); } .icon-btn.danger:hover { border-color: var(--bad); background: var(--bad-soft); }
    .full { display: block; max-width: 100%; max-height: 70vh; margin: 0 auto; border-radius: var(--r-sm); background: #111; }
    .pdf { width: 100%; height: 70vh; border: 0; border-radius: var(--r-sm); }
  `,
})
export class PatientPage implements OnInit, OnDestroy {
  protected readonly auth = inject(Auth);
  private readonly api = inject(Api);
  private readonly notify = inject(Notify);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly photos = inject(PhotoCache);
  readonly id = input.required<string>();
  /** ?ver=historia|citas|archivos abre directamente esa sección. */
  readonly ver = input<string>();
  readonly p = signal<Patient | null>(null);
  readonly side = signal<Side>('citas');
  readonly notes = signal<ClinicalNote[]>([]);
  readonly teeth = signal<ToothRecord[]>([]);
  readonly files = signal<PatientFile[]>([]);
  readonly thumbs = signal<Record<number, string>>({});
  readonly services = signal<Service[]>([]);
  readonly dentists = signal<Dentist[]>([]);
  readonly drawer = signal<DrawerStart | null>(null);
  readonly viewing = signal<{ file: PatientFile; url: string; safe: SafeResourceUrl } | null>(null);
  readonly dirty = signal(false);
  readonly saving = signal(false);
  readonly over = signal(false);
  readonly uploading = signal('');
  readonly catFilter = signal<Cat | null>(null);
  edit: { firstName?: string; lastName?: string; phone?: string; email?: string; address?: string; allergies?: string; medicalNotes?: string; sex?: string; birthDate?: string } = {};
  note = { title: '', body: '', teeth: '' };
  upCat: Cat = 'RADIOGRAFIA';
  upNote = '';

  protected readonly money = money;
  protected readonly appt = APPT;
  protected readonly color = APPT_COLOR;
  protected readonly icon = APPT_ICON;
  protected readonly age = age;
  protected readonly dmy = dmy;
  protected readonly ini = initials;
  protected readonly cats = Object.entries(FILE_CAT) as [Cat, string][];
  /** Editar datos y foto (permiso patients.edit); sin él la ficha es de solo lectura. */
  protected readonly canEdit = this.auth.can('patients.edit');

  readonly tabs = computed(() => [
    ...(this.auth.can('clinical') ? [{ id: 'historia' as Side, label: 'Historia clínica', icon: 'heart' }] : []),
    { id: 'citas' as Side, label: `Citas (${this.p()?.appointments.length ?? 0})`, icon: 'calendar' },
    ...(this.auth.can('clinical') ? [{ id: 'odontograma' as Side, label: 'Odontograma', icon: 'tooth' }] : []),
    ...(this.auth.can('files') ? [{ id: 'archivos' as Side, label: `Carpeta (${this.files().length})`, icon: 'folder' }] : []),
  ]);
  readonly stats = computed(() => {
    const list = this.p()?.appointments ?? [];
    const now = new Date();
    const done = list.filter((a) => a.status === 'COMPLETED');
    return {
      done: done.length,
      upcoming: list.filter((a) => new Date(a.startsAt) > now && (a.status === 'PENDING' || a.status === 'CONFIRMED')).length,
      last: done.length ? dmy(done.reduce((m, a) => (a.startsAt > m ? a.startsAt : m), done[0].startsAt)) : null,
    };
  });
  readonly next = computed(() => [...(this.p()?.appointments ?? [])]
    .filter((a) => new Date(a.startsAt) > new Date() && (a.status === 'PENDING' || a.status === 'CONFIRMED'))
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt))[0] ?? null);
  readonly shownFiles = computed(() => (this.catFilter() ? this.files().filter((f) => f.category === this.catFilter()) : this.files()));

  time = (iso: string) => toLima(iso).time;
  stamp = (iso: string) => `${dmy(iso)} · ${toLima(iso).time}`;
  when = (iso: string) => `${dmy(iso)} a las ${toLima(iso).time}`;
  wa = (phone: string) => 'https://wa.me/51' + phone.replace(/\D/g, '').slice(-9);
  cat = (c: string) => FILE_CAT[c] ?? c;
  size = (b: number) => (b > 1_048_576 ? `${(b / 1_048_576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
  countCat = (c: Cat) => this.files().filter((f) => f.category === c).length;

  async ngOnInit() {
    const [services, dentists] = await Promise.all([this.api.get<Service[]>('treatments'), this.api.get<Dentist[]>('staff/dentists')]);
    this.services.set(services);
    this.dentists.set(dentists);
    await Promise.all([this.load(), this.loadFiles()]);
    const want = (this.ver() as Side | undefined) ?? (this.auth.can('clinical') ? 'historia' : 'citas');
    await this.openSide(this.tabs().some((t) => t.id === want) ? want : 'citas');
  }
  ngOnDestroy() {
    for (const u of Object.values(this.thumbs())) URL.revokeObjectURL(u);
    this.closePreview();
  }

  async load() {
    const p = await this.api.get<Patient>(`patients/${this.id()}`);
    this.p.set(p);
    this.reset();
  }
  reset() {
    const p = this.p()!;
    this.edit = {
      firstName: p.firstName, lastName: p.lastName, phone: p.phone ?? '', email: p.email ?? '', address: p.address ?? '',
      allergies: p.allergies ?? '', medicalNotes: p.medicalNotes ?? '', sex: p.sex ?? undefined,
      birthDate: p.birthDate ? toLima(p.birthDate).date : '',
    };
    this.dirty.set(false);
  }

  async openSide(t: Side) {
    this.side.set(t);
    if (t === 'historia') this.notes.set(await this.api.get<ClinicalNote[]>(`patients/${this.id()}/notes`));
    if (t === 'odontograma') this.teeth.set(await this.api.get<ToothRecord[]>(`patients/${this.id()}/odontogram`));
  }

  async saveData() {
    this.saving.set(true);
    try {
      const body = Object.fromEntries(Object.entries(this.edit).filter(([, v]) => v !== '' && v !== undefined));
      await this.api.patch(`patients/${this.id()}`, body);
      await this.load();
      this.notify.ok('Datos del paciente guardados');
    } catch (e) {
      this.notify.error(errorMessage(e));
    } finally {
      this.saving.set(false);
    }
  }

  async addNote() {
    try {
      const n = await this.api.post<ClinicalNote>(`patients/${this.id()}/notes`, { ...this.note, teeth: this.note.teeth || undefined });
      this.notes.set([n, ...this.notes()]);
      this.note = { title: '', body: '', teeth: '' };
      this.notify.ok('Nota agregada a la historia clínica');
    } catch (e) {
      this.notify.error(errorMessage(e));
    }
  }

  async setTooth(e: { tooth: number; surface: string | null; condition: string }) {
    await this.api.put(`patients/${this.id()}/odontogram`, e);
    this.teeth.set(await this.api.get<ToothRecord[]>(`patients/${this.id()}/odontogram`));
  }

  // ── Foto ──
  async setPhoto(ev: Event) {
    const input = ev.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    try {
      const data = await this.shrink(file);
      await this.api.put(`patients/${this.id()}/photo`, { mime: 'image/jpeg', data });
      this.photos.forget(Number(this.id()));
      await this.load();
      this.notify.ok('Foto actualizada');
    } catch (e) {
      this.notify.error(errorMessage(e));
    }
  }
  async removePhoto() {
    if (!(await this.notify.confirm('¿Quitar la foto?', 'Se mostrarán sus iniciales en su lugar.', 'Quitar foto', true))) return;
    await this.api.delete(`patients/${this.id()}/photo`);
    this.photos.forget(Number(this.id()));
    await this.load();
    this.notify.ok('Foto quitada');
  }
  /** Recorta al centro en cuadrado y reduce a 480 px (JPEG) antes de subir. */
  private async shrink(file: File) {
    const img = await createImageBitmap(file);
    const side = Math.min(img.width, img.height);
    const c = document.createElement('canvas');
    c.width = c.height = Math.min(480, side);
    c.getContext('2d')!.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.86).split(',')[1];
  }

  // ── Carpeta de archivos ──
  async loadFiles() {
    if (!this.auth.can('files')) return;
    const list = await this.api.get<PatientFile[]>(`patients/${this.id()}/files`);
    this.files.set(list);
    // Miniaturas de imágenes (se piden con la sesión, por eso como blob).
    const have = this.thumbs();
    for (const f of list.filter((x) => x.mime.startsWith('image/') && !have[x.id]).slice(0, 40)) {
      void this.blobUrl(f).then((u) => this.thumbs.update((t) => ({ ...t, [f.id]: u })));
    }
  }
  private async blobUrl(f: PatientFile) {
    return URL.createObjectURL(await firstValueFrom(this.api.blob(`patients/${this.id()}/files/${f.id}/raw`)));
  }

  onPick(ev: Event) {
    const input = ev.target as HTMLInputElement;
    void this.upload([...(input.files ?? [])]);
    input.value = '';
  }
  onDrop(ev: DragEvent) {
    ev.preventDefault();
    this.over.set(false);
    void this.upload([...(ev.dataTransfer?.files ?? [])]);
  }
  private async upload(list: File[]) {
    let ok = 0;
    for (const file of list) {
      if (file.size > 12 * 1_048_576) { this.notify.error(`${file.name} pesa más de 12 MB`); continue; }
      this.uploading.set(file.name);
      try {
        const data = await new Promise<string>((res, rej) => {
          const r = new FileReader();
          r.onload = () => res(String(r.result).split(',')[1] ?? '');
          r.onerror = () => rej(r.error);
          r.readAsDataURL(file);
        });
        await this.api.post(`patients/${this.id()}/files`, { name: file.name, mime: file.type || 'application/octet-stream', category: this.upCat, note: this.upNote || undefined, data });
        ok++;
      } catch (e) {
        this.notify.error(`${file.name}: ${errorMessage(e)}`);
      }
    }
    this.uploading.set('');
    if (ok) {
      this.notify.ok(ok === 1 ? 'Archivo agregado a la carpeta' : `${ok} archivos agregados a la carpeta`);
      this.upNote = '';
      await this.loadFiles();
    }
  }

  async preview(f: PatientFile) {
    const url = this.thumbs()[f.id] ?? (await this.blobUrl(f));
    this.viewing.set({ file: f, url, safe: this.sanitizer.bypassSecurityTrustResourceUrl(url) });
  }
  closePreview() {
    const v = this.viewing();
    if (v && v.url !== this.thumbs()[v.file.id]) URL.revokeObjectURL(v.url);
    this.viewing.set(null);
  }
  async download(f: PatientFile) {
    const url = await this.blobUrl(f);
    const a = document.createElement('a');
    a.href = url;
    a.download = f.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
  async remove(f: PatientFile) {
    if (!(await this.notify.confirm('¿Eliminar archivo?', `"${f.name}" se borrará de la carpeta del paciente. No se puede deshacer.`, 'Eliminar', true))) return;
    try {
      await this.api.delete(`patients/${this.id()}/files/${f.id}`);
      this.files.update((l) => l.filter((x) => x.id !== f.id));
      this.notify.ok('Archivo eliminado');
    } catch (e) {
      this.notify.error(errorMessage(e));
    }
  }
}
