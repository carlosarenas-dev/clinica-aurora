import { Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Api, type Appointment, type ClinicalNote, type DayPlan, type Dentist, type Patient, type PatientRow, type Service } from '../core/api';
import { Auth } from '../core/auth';
import { age, dmy, errorMessage, initials, longDate, money, toLima, todayLima } from '../core/format';
import { ClockPicker } from '../ui/clock-picker';
import { Avatar } from '../ui/avatar';
import { Icon } from '../ui/icon';
import { Modal } from '../ui/modal';
import { Notify } from '../ui/toast';
import { APPT, APPT_ICON, PAY, SOURCE } from './status';

export interface DrawerStart {
  id?: number; date?: string; time?: string; dentistId?: number; patient?: PatientRow;
  /** Agendar un control pedido por el odontólogo, o la cita que pidió alguien por la web. */
  serviceId?: number; notes?: string; followUpId?: number; messageId?: number;
}

/**
 * Ventana de cita. Nueva: paciente (buscar o registrar), tratamiento, odontólogo, fecha, hora en reloj (solo dentro de su
 * horario) y pago. Existente: estado, pago, reprogramación y, para el odontólogo, la ficha e historia del paciente al lado.
 */
@Component({
  selector: 'app-appointment-modal',
  imports: [FormsModule, NgTemplateOutlet, RouterLink, Modal, Icon, ClockPicker, Avatar],
  template: `
    <app-modal [title]="current() ? 'Cita' : 'Nueva cita'" [subtitle]="subtitle()" [size]="current() && showHistory() ? 'lg' : 'md'" (closed)="closed.emit(changed)">
      <div class="layout" [class.split]="current() && showHistory()">
        <div class="main">
          @if (current(); as a) {
            <!-- Cabecera de la cita -->
            <div class="who">
              <app-avatar [patientId]="a.patient.id" [photo]="a.patient.photo" [first]="a.patient.firstName" [last]="a.patient.lastName" [size]="52" />
              <div>
                <strong>{{ a.patient.firstName }} {{ a.patient.lastName }}</strong>
                <span class="muted">DNI {{ a.patient.docNumber }}@if (a.patient.phone) { · <app-icon name="phone" [size]="12" /> {{ a.patient.phone }}}</span>
              </div>
              <span class="status" [class]="appt[a.status].tone"><app-icon [name]="apptIcon[a.status]" [size]="13" /> {{ appt[a.status].label }}</span>
            </div>
            <dl class="facts">
              <div><dt>Tratamiento</dt><dd>{{ a.service?.name ?? 'Sin especificar' }}</dd></div>
              <div><dt>Odontólogo</dt><dd><i class="dot" [style.background]="a.dentist.color"></i>{{ a.dentist.firstName }} {{ a.dentist.lastName }}</dd></div>
              <div><dt>Cuándo</dt><dd>{{ when(a.startsAt) }}</dd></div>
              <div><dt>Registrada por</dt><dd>{{ source[a.source] }}</dd></div>
            </dl>

            <!-- Señales rápidas: lo que dijo el paciente y si ya está en la clínica -->
            <div class="chips">
              @if (a.arrivedAt) { <span class="chip ok"><app-icon name="ok" [size]="13" /> En la clínica desde {{ hour(a.arrivedAt) }}</span> }
              @if (a.patientConfirmedAt) { <span class="chip"><app-icon name="chat" [size]="13" /> Confirmó que viene</span> }
              @if (a.changeRequestedAt) { <span class="chip warn"><app-icon name="alert" [size]="13" /> Pidió cambiar o cancelar por WhatsApp</span> }
            </div>

            @if (a.paidAt) {
              <div class="alert" [class.ok]="!a.refundedAt">
                <app-icon name="ok" [size]="18" />
                <span>
                  @if (a.refundedAt) { Pago de {{ money(a.paidAmount!) }} devuelto · {{ stamp(a.refundedAt) }} }
                  @else { Pagado {{ money(a.paidAmount!) }} con {{ pay[a.paymentMethod!] }}@if (a.paymentRef) { · op. {{ a.paymentRef }}} }
                  @if (a.invoices?.length) {
                    · @for (i of a.invoices; track i.id) { @if (canBill) { <a [routerLink]="['/panel/caja', i.id]" (click)="closed.emit(changed)">{{ i.series }}-{{ i.number }}</a> } @else { {{ i.series }}-{{ i.number }} } }
                  }
                </span>
              </div>
              @if (!a.refundedAt && !a.invoices?.length && a.status !== 'CANCELLED' && canBill) {
                <div class="box row">
                  <span><app-icon name="receipt" [size]="15" /> Este cobro aún no tiene comprobante.</span>
                  <button class="btn sm" type="button" [disabled]="busy()" (click)="emitInvoice()">Emitir boleta</button>
                </div>
              }
            } @else if (a.status !== 'CANCELLED' && !book) {
              <p class="alert warn"><app-icon name="wallet" [size]="16" /> Pago pendiente: lo registra recepción.</p>
            } @else if (a.status !== 'CANCELLED') {
              <fieldset class="box">
                <legend><app-icon name="wallet" [size]="15" /> Cobrar</legend>
                <ng-container *ngTemplateOutlet="pay_" />
                <button class="btn gum sm" type="button" [disabled]="busy()" (click)="registerPay()"><app-icon name="check" [size]="15" /> {{ canBill && doc.type ? 'Cobrar y emitir ' + (doc.type === 'FACTURA' ? 'factura' : 'boleta') : 'Registrar pago' }}</button>
              </fieldset>
            }

            @if (active(a)) {
              <!-- Odontólogo: terminar la consulta en un solo paso -->
              @if (canFinish(a)) {
                <fieldset class="box finish">
                  <legend><app-icon name="ok" [size]="15" /> Terminar consulta</legend>
                  <label class="field wide"><span>Qué se hizo (va a la historia clínica)</span><textarea rows="3" [(ngModel)]="fin.note" placeholder="Procedimiento, hallazgos, indicaciones…"></textarea></label>
                  <div class="form-grid three">
                    <label class="field"><span>Piezas</span><input [(ngModel)]="fin.teeth" placeholder="16, 17" /></label>
                    <label class="field"><span>Próximo control</span>
                      <select [(ngModel)]="fin.weeks">
                        <option [ngValue]="0">No necesita</option>
                        @for (w of weeks; track w[0]) { <option [ngValue]="w[0]">{{ w[1] }}</option> }
                      </select>
                    </label>
                    @if (fin.weeks) {
                      <label class="field"><span>Para</span>
                        <select [(ngModel)]="fin.serviceId"><option [ngValue]="null">Mismo tratamiento</option>@for (s of services(); track s.id) { <option [ngValue]="s.id">{{ s.name }}</option> }</select>
                      </label>
                    }
                  </div>
                  @if (fin.weeks) { <p class="muted hint">Recepción lo verá en su lista «Por agendar» y le escribirá al paciente.</p> }
                  <button class="btn gum sm" type="button" [disabled]="busy()" (click)="finish()"><app-icon name="check" [size]="15" /> Terminar consulta</button>
                </fieldset>
              }

              <div class="quick">
                @if (!a.arrivedAt && isToday(a)) { <button class="btn ghost sm" type="button" (click)="arrive()"><app-icon name="user-check" [size]="15" /> Llegó el paciente</button> }
                @if (a.arrivedAt && !canFinish(a)) { <button class="btn ghost sm" type="button" (click)="arrive(true)">Quitar llegada</button> }
                @if ((book || a.dentist.id === me?.id) && !a.arrivedAt && isPast(a)) { <button class="btn ghost sm" type="button" (click)="setStatus('NO_SHOW')"><app-icon name="alert" [size]="15" /> No asistió</button> }
                @if (book && !cancelling()) { <button class="btn danger sm" type="button" (click)="cancel()"><app-icon name="x-circle" [size]="15" /> Cancelar cita</button> }
              </div>

              @if (cancelling()) {
                <div class="box cancel">
                  <strong>La cita está pagada ({{ money(a.paidAmount!) }}). ¿Qué hacemos con el pago?</strong>
                  <div class="quick">
                    <button class="btn danger sm" type="button" [disabled]="busy()" (click)="doCancel(true)">Cancelar y devolver</button>
                    <button class="btn ghost sm" type="button" [disabled]="busy()" (click)="doCancel(false)">Cancelar y retener el pago</button>
                    <button class="btn ghost sm" type="button" (click)="cancelling.set(false)">Volver</button>
                  </div>
                  <small class="muted">Devolver anula la boleta con una nota de crédito. Retener (aviso tardío) deja el cobro como ingreso.</small>
                </div>
              }

              @if (book) {
                <details class="resched" [open]="rescheduling() || !!a.changeRequestedAt" (toggle)="rescheduling.set($any($event.target).open)">
                  <summary><app-icon name="calendar" [size]="15" /> Reprogramar @if (a.paidAt) { <span class="muted">(el pago se mantiene)</span> }</summary>
                  <ng-container *ngTemplateOutlet="when_" />
                </details>
              }
            }
          } @else {
            <!-- Paciente -->
            <section class="step">
              <h3><span>1</span> Paciente</h3>
              @if (patient(); as p) {
                <div class="picked">
                  <app-avatar [patientId]="p.id" [photo]="p.hasPhoto || p.photo" [first]="p.firstName" [last]="p.lastName" [size]="40" />
                  <div><strong>{{ p.firstName }} {{ p.lastName }}</strong><span class="muted">DNI {{ p.docNumber }}@if (p.phone) { · {{ p.phone }}}</span></div>
                  <button type="button" class="btn ghost sm" (click)="patient.set(null)">Cambiar</button>
                </div>
              } @else {
                <div class="search">
                  <app-icon name="search" [size]="16" />
                  <input [(ngModel)]="query" (ngModelChange)="search()" placeholder="Buscar por DNI, nombre o apellido" autocomplete="off" />
                </div>
                @if (results().length) {
                  <ul class="results">
                    @for (p of results(); track p.id) {
                      <li><button type="button" (click)="patient.set(p); results.set([])"><app-avatar [patientId]="p.id" [photo]="p.hasPhoto" [first]="p.firstName" [last]="p.lastName" [size]="32" />{{ p.lastName }}, {{ p.firstName }} <span class="muted">DNI {{ p.docNumber }}</span></button></li>
                    }
                  </ul>
                }
                @if (query.length > 2 && !results().length) {
                  <fieldset class="box">
                    <legend><app-icon name="user-plus" [size]="15" /> Paciente nuevo</legend>
                    <div class="form-grid">
                      <label class="field"><span>DNI *</span><input [(ngModel)]="np.docNumber" maxlength="8" inputmode="numeric" /></label>
                      <label class="field"><span>Celular (WhatsApp) *</span><input [(ngModel)]="np.phone" inputmode="tel" /></label>
                      <label class="field"><span>Nombres *</span><input [(ngModel)]="np.firstName" /></label>
                      <label class="field"><span>Apellidos *</span><input [(ngModel)]="np.lastName" /></label>
                      <label class="field"><span>Correo</span><input type="email" [(ngModel)]="np.email" /></label>
                      <label class="field"><span>Fecha de nacimiento</span><input type="date" [(ngModel)]="np.birthDate" /></label>
                      <label class="field wide"><span>Alergias o condiciones</span><input [(ngModel)]="np.allergies" placeholder="Penicilina, hipertensión, embarazo…" /></label>
                    </div>
                  </fieldset>
                } @else if (query.length <= 2) {
                  <p class="muted hint">Si no está registrado, escribe su DNI y se abre el formulario de paciente nuevo.</p>
                }
              }
            </section>

            <section class="step">
              <h3><span>2</span> Tratamiento y horario</h3>
              <ng-container *ngTemplateOutlet="when_" />
              <label class="field wide notes"><span>Notas para el odontólogo</span><textarea [(ngModel)]="notes" rows="2" placeholder="Motivo de consulta, indicaciones…"></textarea></label>
            </section>

            <section class="step">
              <h3><span>3</span> Pago</h3>
              <label class="switch"><input type="checkbox" [(ngModel)]="payNow" /><span></span> El paciente ya pagó: la cita queda <b>confirmada</b></label>
              @if (payNow) {
                <ng-container *ngTemplateOutlet="pay_" />
              } @else {
                <p class="alert warn"><app-icon name="wallet" [size]="16" /> Quedará con <b>pago pendiente</b> y aparecerá en el inicio hasta registrar el pago.</p>
              }
            </section>
          }

          @if (error()) { <p class="alert bad"><app-icon name="alert" [size]="16" /> {{ error() }}</p> }
        </div>

        <!-- Ficha clínica al lado (odontólogo y administración) -->
        @if (current() && showHistory()) {
          <aside class="history">
            @if (full(); as p) {
              <div class="h-head">
                <h3>Ficha del paciente</h3>
                <a class="btn ghost sm" [routerLink]="['/panel/pacientes', p.id]" (click)="closed.emit(changed)"><app-icon name="folder" [size]="14" /> Abrir ficha</a>
              </div>
              @if (p.allergies) { <p class="alert bad"><app-icon name="shield" [size]="16" /> <b>Alergias / condiciones:</b> {{ p.allergies }}</p> }
              <dl class="facts two">
                <div><dt>Edad</dt><dd>{{ age(p.birthDate) ?? '—' }}@if (age(p.birthDate) !== null) { años}</dd></div>
                <div><dt>Visitas</dt><dd>{{ visits() }} atendidas</dd></div>
                <div><dt>Celular</dt><dd>{{ p.phone ?? '—' }}</dd></div>
                <div><dt>Archivos</dt><dd>{{ p._count?.files ?? 0 }} en su carpeta</dd></div>
              </dl>
              @if (p.medicalNotes) { <p class="med"><b>Antecedentes:</b> {{ p.medicalNotes }}</p> }
              <h4>Historia clínica</h4>
              <ol class="notes-list">
                @for (n of notesList().slice(0, 6); track n.id) {
                  <li><span class="nd">{{ dmy(n.date) }}</span><div><b>{{ n.title }}</b>@if (n.teeth) { <span class="teeth">piezas {{ n.teeth }}</span>}<p>{{ n.body }}</p><small>Dr(a). {{ n.author.firstName }} {{ n.author.lastName }}</small></div></li>
                } @empty { <li class="muted">Sin notas clínicas todavía.</li> }
              </ol>
              <h4>Citas anteriores</h4>
              <ul class="past">
                @for (x of pastAppts(); track x.id) {
                  <li><span>{{ dmy(x.startsAt) }}</span><span>{{ x.service?.name ?? 'Cita' }}</span><span class="status" [class]="appt[x.status].tone">{{ appt[x.status].label }}</span></li>
                } @empty { <li class="muted">Es su primera cita.</li> }
              </ul>
            } @else {
              <p class="muted">Cargando ficha…</p>
            }
          </aside>
        }
      </div>

      <ng-template #pay_>
        <div class="form-grid three">
          <label class="field"><span>Monto (S/)</span><input type="number" min="0" step="0.10" [(ngModel)]="payment.amount" /></label>
          <label class="field"><span>Medio</span><select [(ngModel)]="payment.method">@for (m of pays; track m[0]) { <option [value]="m[0]">{{ m[1] }}</option> }</select></label>
          <label class="field"><span>N.º de operación</span><input [(ngModel)]="payment.ref" [disabled]="payment.method === 'CASH'" [placeholder]="payment.method === 'CASH' ? 'No aplica' : 'Del voucher'" /></label>
        </div>
        @if (canBill) {
          <div class="form-grid three">
            <label class="field"><span>Comprobante</span>
              <select [(ngModel)]="doc.type"><option value="BOLETA">Boleta al paciente</option><option value="FACTURA">Factura (RUC)</option><option value="">Lo emito después</option></select>
            </label>
            @if (doc.type === 'FACTURA') {
              <label class="field"><span>RUC</span><input [(ngModel)]="doc.ruc" maxlength="11" inputmode="numeric" /></label>
              <label class="field"><span>Razón social</span><input [(ngModel)]="doc.name" /></label>
            }
          </div>
        }
      </ng-template>

      <ng-template #when_>
        <div class="form-grid">
          <label class="field wide"><span>Tratamiento</span>
            <select [(ngModel)]="serviceId" (ngModelChange)="onService()">
              <option [ngValue]="null">Consulta general (30 min)</option>
              @for (s of services(); track s.id) { <option [ngValue]="s.id">{{ s.name }} · {{ s.durationMin }} min · {{ money(s.price) }}</option> }
            </select>
          </label>
          <label class="field"><span>Odontólogo</span>
            <select [(ngModel)]="dentistId" (ngModelChange)="time = ''; loadPlan()">
              @for (d of dentists(); track d.id) { <option [ngValue]="d.id">{{ d.firstName }} {{ d.lastName }}</option> }
            </select>
          </label>
          <label class="field"><span>Fecha</span><input type="date" [(ngModel)]="date" [min]="today" (ngModelChange)="time = ''; loadPlan()" /></label>
        </div>
        <div class="clock"><app-clock-picker [plan]="plan()" [value]="time" (valueChange)="time = $event" /></div>
      </ng-template>

      <ng-container modal-foot>
        <button class="btn ghost" type="button" (click)="closed.emit(changed)">Cerrar</button>
        @if (!current()) {
          <button class="btn" type="button" [disabled]="busy()" (click)="save()"><app-icon name="save" [size]="16" /> {{ payNow ? 'Agendar y confirmar' : 'Agendar con pago pendiente' }}</button>
        } @else if (rescheduling()) {
          <button class="btn" type="button" [disabled]="busy() || !time" (click)="save()"><app-icon name="save" [size]="16" /> Guardar nuevo horario</button>
        }
      </ng-container>
    </app-modal>
  `,
  styles: `
    .layout.split { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 0.9fr); gap: 1.5rem; }
    @media (max-width: 860px) { .layout.split { grid-template-columns: 1fr; } }
    .main { display: grid; gap: 1rem; align-content: start; }
    .who { display: flex; align-items: center; gap: 0.75rem; flex-wrap: wrap; }
    .who > div { display: grid; flex: 1; min-width: 10rem; } .who strong { font: 650 1.2rem var(--display); color: var(--ink); }
    .who .muted { display: inline-flex; align-items: center; gap: 0.25rem; font-size: 0.88rem; }
    .av { width: 2.75rem; height: 2.75rem; border-radius: 50%; background: var(--ink); color: var(--white); display: grid; place-items: center; font: 600 0.95rem var(--display); flex-shrink: 0; }
    .av.sm { width: 2rem; height: 2rem; font-size: 0.75rem; }
    .status { display: inline-flex; align-items: center; gap: 0.3rem; }
    .facts { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.6rem 1rem; margin: 0; padding: 0.9rem 1rem; background: var(--porcelain); border-radius: var(--r-md); }
    .facts dt { font-size: 0.75rem; color: var(--slate); } .facts dd { margin: 0; font-weight: 500; display: flex; align-items: center; gap: 0.35rem; }
    .dot { width: 0.6rem; height: 0.6rem; border-radius: 50%; display: inline-block; }
    .alert { display: flex; align-items: flex-start; gap: 0.5rem; padding: 0.65rem 0.85rem; border-radius: var(--r-sm); font-size: 0.9rem; margin: 0; }
    .alert app-icon { margin-top: 0.1rem; }
    .alert.ok { background: var(--ok-soft); color: var(--ok); } .alert.warn { background: var(--warn-soft); color: #8a5a10; } .alert.bad { background: var(--bad-soft); color: var(--bad); }
    .box { border: 1.5px solid var(--line); border-radius: var(--r-md); padding: 0.75rem 1rem 1rem; display: grid; gap: 0.75rem; margin: 0; }
    .box legend { display: flex; align-items: center; gap: 0.35rem; font-weight: 600; color: var(--ink); padding: 0 0.3rem; font-size: 0.92rem; }
    .box .btn { justify-self: start; }
    .three { grid-template-columns: repeat(3, minmax(0, 1fr)); } @media (max-width: 560px) { .three { grid-template-columns: 1fr; } }
    .quick { display: flex; flex-wrap: wrap; gap: 0.4rem; }
    .chips { display: flex; flex-wrap: wrap; gap: 0.35rem; } .chips:empty { display: none; }
    .chip { display: inline-flex; align-items: center; gap: 0.3rem; font-size: 0.8rem; padding: 0.2rem 0.6rem; border-radius: var(--r-pill); background: var(--porcelain); color: var(--text); }
    .chip.ok { background: var(--ok-soft); color: var(--ok); } .chip.warn { background: var(--warn-soft); color: #8a5a10; }
    .box.row { display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; flex-wrap: wrap; padding: 0.65rem 0.9rem; font-size: 0.9rem; }
    .box.row span { display: inline-flex; align-items: center; gap: 0.4rem; }
    .box.finish { border-color: var(--gum); background: color-mix(in srgb, var(--gum-soft) 35%, var(--white)); }
    .box.cancel { border-color: var(--bad); padding: 0.85rem 1rem; } .box.cancel strong { color: var(--ink); font-size: 0.92rem; }
    .alert a { color: inherit; font-weight: 600; }
    .resched { border: 1.5px solid var(--line); border-radius: var(--r-md); padding: 0.75rem 1rem; }
    .resched summary { cursor: pointer; font-weight: 600; color: var(--ink); display: flex; align-items: center; gap: 0.4rem; }
    .resched[open] summary { margin-bottom: 0.9rem; }
    .step { display: grid; gap: 0.75rem; padding-bottom: 1rem; border-bottom: 1px solid var(--line); }
    .step:last-of-type { border-bottom: 0; }
    .step h3 { font-size: 1rem; display: flex; align-items: center; gap: 0.5rem; }
    .step h3 span { width: 1.5rem; height: 1.5rem; border-radius: 50%; background: var(--gum-soft); color: var(--gum); display: grid; place-items: center; font-size: 0.8rem; }
    .search { display: flex; align-items: center; gap: 0.5rem; border: 1.5px solid var(--line); border-radius: var(--r-sm); padding: 0 0.75rem; color: var(--slate); background: var(--white); }
    .search:focus-within { border-color: var(--ink); }
    .search input { border: 0; padding-left: 0; } .search input:focus { outline: none; }
    .picked { display: flex; align-items: center; gap: 0.65rem; padding: 0.6rem 0.75rem; border: 1.5px solid var(--ok); background: var(--ok-soft); border-radius: var(--r-sm); }
    .picked > div { display: grid; flex: 1; } .picked .muted { font-size: 0.85rem; }
    .results { list-style: none; margin: -0.4rem 0 0; padding: 0.25rem; border: 1px solid var(--line); border-radius: var(--r-sm); max-height: 14rem; overflow-y: auto; }
    .results button { all: unset; box-sizing: border-box; display: flex; align-items: center; gap: 0.6rem; width: 100%; padding: 0.45rem 0.5rem; cursor: pointer; border-radius: 6px; }
    .results button:hover { background: var(--porcelain); }
    .hint { font-size: 0.85rem; }
    .clock { margin-top: 0.25rem; }
    .notes textarea { min-height: 3.5rem; }
    .switch { display: flex; align-items: center; gap: 0.6rem; font-size: 0.92rem; cursor: pointer; }
    .switch input { position: absolute; opacity: 0; width: 1px; }
    .switch span { width: 2.4rem; height: 1.35rem; border-radius: 1rem; background: var(--line); position: relative; transition: background 0.15s; flex-shrink: 0; }
    .switch span::after { content: ''; position: absolute; top: 3px; left: 3px; width: calc(1.35rem - 6px); height: calc(1.35rem - 6px); border-radius: 50%; background: var(--white); transition: transform 0.15s; box-shadow: 0 1px 2px rgb(0 0 0 / 0.2); }
    .switch input:checked + span { background: var(--ok); } .switch input:checked + span::after { transform: translateX(1.05rem); }
    .switch input:focus-visible + span { outline: 3px solid color-mix(in srgb, var(--gum) 60%, transparent); }
    .history { border-left: 1px solid var(--line); padding-left: 1.5rem; display: grid; gap: 0.85rem; align-content: start; }
    @media (max-width: 860px) { .history { border-left: 0; padding-left: 0; border-top: 1px solid var(--line); padding-top: 1rem; } }
    .h-head { display: flex; justify-content: space-between; align-items: center; } .h-head h3 { font-size: 1.05rem; }
    .facts.two { background: var(--white); border: 1px solid var(--line); }
    .med { font-size: 0.88rem; }
    h4 { font-size: 0.82rem; text-transform: uppercase; letter-spacing: 0.06em; color: var(--slate); font-family: var(--body); margin-top: 0.4rem; }
    .notes-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 0.7rem; max-height: 20rem; overflow-y: auto; }
    .notes-list li { display: grid; grid-template-columns: 5.8rem 1fr; gap: 0.75rem; font-size: 0.86rem; border-left: 2px solid var(--gum-soft); padding-left: 0.6rem; }
    .nd { color: var(--slate); font-variant-numeric: tabular-nums; } .notes-list b { color: var(--ink); } .notes-list p { margin: 0.15rem 0; color: var(--text); } .notes-list small { color: var(--slate); }
    .teeth { margin-left: 0.4rem; font-size: 0.75rem; background: var(--porcelain); padding: 0.05rem 0.4rem; border-radius: var(--r-pill); color: var(--slate); }
    .past { list-style: none; margin: 0; padding: 0; font-size: 0.85rem; }
    .past li { display: grid; grid-template-columns: 5.5rem 1fr auto; gap: 0.5rem; align-items: center; padding: 0.4rem 0; border-bottom: 1px solid var(--line); }
  `,
})
export class AppointmentModal {
  protected readonly auth = inject(Auth);
  private readonly api = inject(Api);
  private readonly notify = inject(Notify);
  readonly start = input<DrawerStart>({});
  readonly services = input.required<Service[]>();
  readonly dentists = input.required<Dentist[]>();
  readonly closed = output<boolean>();

  readonly current = signal<Appointment | null>(null);
  readonly full = signal<Patient | null>(null);
  readonly notesList = signal<ClinicalNote[]>([]);
  readonly patient = signal<PatientRow | null>(null);
  readonly results = signal<PatientRow[]>([]);
  readonly plan = signal<DayPlan | null>(null);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly rescheduling = signal(false);
  protected changed = false;
  readonly today = todayLima();
  query = '';
  np = { docNumber: '', phone: '', firstName: '', lastName: '', email: '', birthDate: '', allergies: '' };
  serviceId: number | null = null;
  dentistId: number | null = null;
  date = '';
  time = '';
  notes = '';
  payNow = true;
  payment: { amount: number | null; method: string; ref: string } = { amount: null, method: 'YAPE', ref: '' };
  doc: { type: '' | 'BOLETA' | 'FACTURA'; ruc: string; name: string } = { type: 'BOLETA', ruc: '', name: '' };
  fin: { note: string; teeth: string; weeks: number; serviceId: number | null } = { note: '', teeth: '', weeks: 0, serviceId: null };
  readonly cancelling = signal(false);
  protected readonly weeks: [number, string][] = [[1, 'En 1 semana'], [2, 'En 2 semanas'], [4, 'En 1 mes'], [12, 'En 3 meses'], [26, 'En 6 meses'], [52, 'En 1 año']];
  private timer?: ReturnType<typeof setTimeout>;

  protected readonly money = money;
  protected readonly appt = APPT;
  protected readonly apptIcon = APPT_ICON;
  protected readonly source = SOURCE;
  protected readonly pays = Object.entries(PAY);
  protected readonly pay = PAY as Record<string, string>;
  protected readonly age = age;
  protected readonly dmy = dmy;
  protected readonly ini = initials;

  /** El odontólogo (y administración) ven la ficha clínica al lado de la cita. */
  readonly showHistory = computed(() => this.auth.can('clinical'));
  /** Agendar, reprogramar, cancelar y cobrar: recepción (permiso agenda.book). */
  protected readonly book = this.auth.can('agenda.book');
  protected readonly me = this.auth.user();
  protected readonly canBill = this.auth.can('billing');
  protected active(a: Appointment) { return a.status === 'PENDING' || a.status === 'CONFIRMED'; }
  protected isToday(a: Appointment) { return toLima(a.startsAt).date === this.today; }
  protected isPast(a: Appointment) { return new Date(a.startsAt) < new Date(); }
  /** Solo el odontólogo de la cita (o administración) la termina, y desde que empieza el día. */
  protected canFinish(a: Appointment) { return this.auth.can('clinical') && (a.dentist.id === this.me?.id || this.auth.can('admin')) && toLima(a.startsAt).date <= this.today; }
  protected hour(iso: string) { return toLima(iso).time; }
  readonly subtitle = computed(() => {
    const a = this.current();
    return a ? `${longDate(toLima(a.startsAt).date)} · ${toLima(a.startsAt).time}` : 'Registra los datos del paciente, el horario y el pago';
  });
  readonly visits = computed(() => this.full()?.appointments.filter((x) => x.status === 'COMPLETED').length ?? 0);
  readonly pastAppts = computed(() => (this.full()?.appointments ?? []).filter((x) => x.id !== this.current()?.id && new Date(x.startsAt) < new Date()).slice(0, 8));

  constructor() {
    effect(() => void this.init(this.start()));
  }

  private async init(s: DrawerStart) {
    if (s.id) {
      const a = await this.api.get<Appointment>(`appointments/${s.id}`);
      this.current.set(a);
      const t = toLima(a.startsAt);
      this.date = t.date; this.time = t.time; this.dentistId = a.dentist.id; this.serviceId = a.service?.id ?? null; this.notes = a.notes ?? '';
      this.payment.amount = a.service ? Number(a.service.price) : null;
      if (this.showHistory()) {
        const [p, n] = await Promise.all([this.api.get<Patient>(`patients/${a.patient.id}`), this.api.get<ClinicalNote[]>(`patients/${a.patient.id}/notes`)]);
        this.full.set(p);
        this.notesList.set(n);
      }
    } else {
      this.date = s.date && s.date >= this.today ? s.date : this.today;
      this.time = s.time ?? '';
      this.dentistId = s.dentistId ?? this.dentists()[0]?.id ?? null;
      if (s.patient) this.patient.set(s.patient);
      if (s.serviceId) { this.serviceId = s.serviceId; this.payment.amount = Number(this.services().find((x) => x.id === s.serviceId)?.price ?? 0) || null; }
      if (s.notes) this.notes = s.notes;
      if (s.messageId || s.followUpId) this.payNow = false;
    }
    await this.loadPlan();
    // Nueva cita sin odontólogo elegido: se pasa al primero que atiende ese día.
    if (!s.id && !s.dentistId && !this.plan()?.blocks.length) {
      for (const d of this.dentists()) {
        if (d.id === this.dentistId) continue;
        this.dentistId = d.id;
        await this.loadPlan();
        if (this.plan()?.blocks.length) break;
      }
    }
  }

  when(iso: string) { const t = toLima(iso); return `${longDate(t.date)}, ${t.time}`; }
  stamp(iso: string) { const t = toLima(iso); return `${dmy(iso)} ${t.time}`; }

  search() {
    clearTimeout(this.timer);
    this.timer = setTimeout(async () => {
      if (this.query.trim().length < 2) return this.results.set([]);
      const r = await this.api.get<{ items: PatientRow[] }>('patients', { q: this.query, size: 8 });
      this.results.set(r.items);
      if (/^\d{8}$/.test(this.query.trim())) this.np.docNumber = this.query.trim();
    }, 250);
  }

  onService() {
    const svc = this.services().find((x) => x.id === this.serviceId);
    if (svc) this.payment.amount = Number(svc.price);
    this.time = '';
    void this.loadPlan();
  }

  async loadPlan() {
    if (!this.date || !this.dentistId) return this.plan.set(null);
    this.plan.set(await this.api.get<DayPlan>('appointments/day-plan', {
      date: this.date, dentistId: this.dentistId, serviceId: this.serviceId ?? undefined, except: this.current()?.id,
    }));
    if (!this.current() && this.time && !this.plan()!.free.includes(this.time)) this.time = '';
  }

  private paymentBody() {
    const amount = Number(this.payment.amount);
    if (!amount || amount <= 0) throw new Error('Indica el monto pagado');
    if (this.payment.method !== 'CASH' && !this.payment.ref.trim()) throw new Error('Anota el número de operación del pago');
    const invoice = this.canBill && this.doc.type
      ? (this.doc.type === 'FACTURA' ? { type: 'FACTURA', ruc: this.doc.ruc.trim(), name: this.doc.name.trim() } : { type: 'BOLETA' })
      : undefined;
    if (invoice?.type === 'FACTURA' && (!/^\d{11}$/.test(this.doc.ruc.trim()) || !this.doc.name.trim())) throw new Error('Para factura indica RUC (11 dígitos) y razón social');
    return { amount, method: this.payment.method, ref: this.payment.method === 'CASH' ? undefined : this.payment.ref.trim(), invoice };
  }

  async save() {
    this.error.set('');
    this.busy.set(true);
    try {
      if (!this.time) throw new Error('Elige la hora en el reloj');
      const a = this.current();
      if (a) {
        this.current.set(await this.api.patch<Appointment>(`appointments/${a.id}`, { date: this.date, time: this.time, dentistId: this.dentistId, serviceId: this.serviceId }));
        this.notify.ok('Cita reprogramada');
        this.rescheduling.set(false);
        this.changed = true;
        return;
      }
      let p = this.patient();
      if (!p) {
        if (!/^\d{8}$/.test(this.np.docNumber) || !this.np.firstName || !this.np.lastName || !this.np.phone) {
          throw new Error('Elige un paciente o completa DNI (8 dígitos), nombres, apellidos y celular');
        }
        p = await this.api.post<PatientRow>('patients', Object.fromEntries(Object.entries(this.np).filter(([, v]) => v !== '')));
      }
      await this.api.post('appointments', {
        patientId: p.id, dentistId: this.dentistId, serviceId: this.serviceId ?? undefined, date: this.date, time: this.time,
        notes: this.notes || undefined, payment: this.payNow ? this.paymentBody() : undefined,
        followUpId: this.start().followUpId, messageId: this.start().messageId,
      });
      this.notify.ok(this.payNow ? 'Cita agendada y confirmada' : 'Cita agendada con pago pendiente');
      this.closed.emit(true);
    } catch (e) {
      this.error.set(errorMessage(e));
    } finally {
      this.busy.set(false);
    }
  }

  async registerPay() {
    this.error.set('');
    this.busy.set(true);
    try {
      this.current.set(await this.api.post<Appointment>(`appointments/${this.current()!.id}/payment`, this.paymentBody()));
      this.changed = true;
      this.notify.ok(this.current()!.invoices?.length ? 'Pago registrado y comprobante emitido' : 'Pago registrado: la cita quedó confirmada');
    } catch (e) {
      this.error.set(errorMessage(e));
    } finally {
      this.busy.set(false);
    }
  }

  async setStatus(status: string) {
    try {
      this.current.set(await this.api.patch<Appointment>(`appointments/${this.current()!.id}`, { status }));
      this.changed = true;
      this.notify.ok(`Cita marcada como ${APPT[status as keyof typeof APPT].label.toLowerCase()}`);
    } catch (e) {
      this.error.set(errorMessage(e));
    }
  }

  private async run(fn: () => Promise<Appointment>, msg: string) {
    this.error.set('');
    this.busy.set(true);
    try {
      this.current.set(await fn());
      this.changed = true;
      this.notify.ok(msg);
    } catch (e) {
      this.error.set(errorMessage(e));
    } finally {
      this.busy.set(false);
    }
  }

  emitInvoice() {
    const id = this.current()!.id;
    return this.run(async () => { await this.api.post(`appointments/${id}/invoice`, { type: 'BOLETA' }); return this.api.get<Appointment>(`appointments/${id}`); }, 'Boleta emitida');
  }

  arrive(undo = false) {
    return this.run(() => this.api.post<Appointment>(`appointments/${this.current()!.id}/arrive`, { undo }), undo ? 'Llegada quitada' : 'Llegada registrada: el odontólogo lo ve en sala');
  }

  async finish() {
    const f = this.fin;
    await this.run(() => this.api.post<Appointment>(`appointments/${this.current()!.id}/finish`, {
      note: f.note.trim() || undefined, teeth: f.teeth.trim() || undefined,
      followUp: f.weeks ? { weeks: f.weeks, serviceId: f.serviceId ?? undefined } : undefined,
    }), f.weeks ? 'Consulta terminada · control enviado a recepción' : 'Consulta terminada');
    if (!this.error()) {
      this.fin = { note: '', teeth: '', weeks: 0, serviceId: null };
      if (this.showHistory()) this.notesList.set(await this.api.get<ClinicalNote[]>(`patients/${this.current()!.patient.id}/notes`));
    }
  }

  async cancel() {
    const a = this.current()!;
    if (a.paidAt && !a.refundedAt) return this.cancelling.set(true);
    const ok = await this.notify.confirm('¿Cancelar la cita?', `${a.patient.firstName} ${a.patient.lastName} · ${this.when(a.startsAt)}. La hora quedará libre y se avisará al paciente por WhatsApp.`, 'Cancelar cita', true);
    if (ok) await this.doCancel();
  }

  async doCancel(refund?: boolean) {
    await this.run(() => this.api.post<Appointment>(`appointments/${this.current()!.id}/cancel`, { refund }), refund ? 'Cita cancelada y pago devuelto' : 'Cita cancelada');
    this.cancelling.set(false);
  }
}
