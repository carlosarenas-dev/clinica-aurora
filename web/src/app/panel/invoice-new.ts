import { Component, computed, inject, input, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Api, type Appointment, type Invoice, type Patient, type PatientRow, type Service } from '../core/api';
import { errorMessage, money, toLima } from '../core/format';
import { PAY } from './status';

interface Line { serviceId?: number; description: string; quantity: number; unitPrice: number }

@Component({
  selector: 'app-invoice-new',
  imports: [FormsModule, RouterLink],
  template: `
    <div class="page">
      <a routerLink="/panel/caja" class="back">Caja y comprobantes</a>
      <div class="page-head"><div><h1>Emitir comprobante</h1>@if (appointmentLabel()) {<p>Por la cita del {{ appointmentLabel() }}</p>}</div></div>

      <div class="layout">
        <div class="sheet main">
          <div class="type" role="radiogroup" aria-label="Tipo de comprobante">
            <button type="button" role="radio" [attr.aria-checked]="type === 'BOLETA'" [class.on]="type === 'BOLETA'" (click)="setType('BOLETA')">Boleta<small>Persona natural, con DNI</small></button>
            <button type="button" role="radio" [attr.aria-checked]="type === 'FACTURA'" [class.on]="type === 'FACTURA'" (click)="setType('FACTURA')">Factura<small>Empresa o RUC, deduce IGV</small></button>
          </div>

          <h2>Cliente</h2>
          <div class="form-grid">
            @if (type === 'BOLETA') {
              <label class="field"><span>Documento</span>
                <select [(ngModel)]="customer.docType"><option value="DNI">DNI</option><option value="CE">Carné de extranjería</option><option value="PASSPORT">Pasaporte</option><option value="NONE">Sin documento (hasta S/ 700)</option></select>
              </label>
            }
            <label class="field"><span>{{ type === 'FACTURA' ? 'RUC' : 'Número' }}</span><input [(ngModel)]="customer.doc" [disabled]="customer.docType === 'NONE'" /></label>
            <label class="field wide"><span>{{ type === 'FACTURA' ? 'Razón social' : 'Nombre completo' }}</span><input [(ngModel)]="customer.name" /></label>
            @if (type === 'FACTURA') { <label class="field wide"><span>Dirección fiscal</span><input [(ngModel)]="customer.address" /></label> }
          </div>

          <h2>Detalle</h2>
          <table class="data lines">
            <thead><tr><th>Descripción</th><th class="num">Cant.</th><th class="num">P. unit. (con IGV)</th><th class="num">Importe</th><th></th></tr></thead>
            <tbody>
              @for (l of lines(); track $index; let i = $index) {
                <tr>
                  <td><input [(ngModel)]="l.description" (ngModelChange)="touch()" /></td>
                  <td class="num"><input type="number" min="1" step="1" [(ngModel)]="l.quantity" (ngModelChange)="touch()" /></td>
                  <td class="num"><input type="number" min="0" step="0.1" [(ngModel)]="l.unitPrice" (ngModelChange)="touch()" /></td>
                  <td class="num">{{ money(l.quantity * l.unitPrice) }}</td>
                  <td><button class="x" type="button" (click)="remove(i)" aria-label="Quitar línea">✕</button></td>
                </tr>
              }
            </tbody>
          </table>
          <div class="add">
            <select [(ngModel)]="pickService" (ngModelChange)="addService($event)" aria-label="Agregar servicio">
              <option [ngValue]="null">Agregar servicio del catálogo…</option>
              @for (s of services(); track s.id) { <option [ngValue]="s.id">{{ s.name }} ({{ money(s.price) }})</option> }
            </select>
            <button class="btn ghost sm" type="button" (click)="addFree()">Línea libre</button>
          </div>
        </div>

        <aside class="sheet totals">
          <dl>
            <div><dt>Op. gravada</dt><dd>{{ money(totals().subtotal) }}</dd></div>
            <div><dt>IGV 18 %</dt><dd>{{ money(totals().igv) }}</dd></div>
            <div class="grand"><dt>Total</dt><dd>{{ money(totals().total) }}</dd></div>
          </dl>
          <label class="field"><span>Forma de pago</span>
            <select [(ngModel)]="payment">@for (p of pays; track p[0]) {<option [value]="p[0]">{{ p[1] }}</option>}</select>
          </label>
          @if (error()) { <p class="error-text">{{ error() }}</p> }
          <button class="btn gum" type="button" [disabled]="busy() || !lines().length" (click)="emit()">{{ busy() ? 'Enviando a SUNAT…' : 'Emitir ' + (type === 'BOLETA' ? 'boleta' : 'factura') }}</button>
          <p class="fine muted">Se firma y se envía a SUNAT al instante. Si SUNAT no responde, queda guardado para reenviarlo.</p>
        </aside>
      </div>
    </div>
  `,
  styles: `
    .back { font-size: 0.88rem; color: var(--slate); text-decoration: none; display: inline-block; margin-bottom: 0.5rem; }
    .back::before { content: '‹ '; }
    .layout { display: grid; grid-template-columns: minmax(0, 1fr) 300px; gap: 1rem; align-items: start; }
    @media (max-width: 1000px) { .layout { grid-template-columns: 1fr; } }
    .main { display: grid; gap: 1rem; }
    h2 { font-size: 1.05rem; margin-top: 0.5rem; }
    .type { display: grid; grid-template-columns: 1fr 1fr; gap: 0.5rem; }
    .type button { border: 1.5px solid var(--line); background: var(--white); border-radius: var(--r-md); padding: 0.8rem 1rem; text-align: left; font: 650 1.1rem var(--display); color: var(--ink); cursor: pointer; display: grid; gap: 0.15rem; }
    .type small { font: 400 0.82rem var(--body); color: var(--slate); }
    .type button.on { border-color: var(--ink); background: var(--porcelain); }
    .lines input { padding: 0.4rem 0.5rem; }
    .lines td.num input { width: 6.5rem; text-align: right; }
    .add { display: flex; gap: 0.5rem; }
    .add select { flex: 1; }
    .totals { display: grid; gap: 1rem; position: sticky; top: 1rem; }
    dl { margin: 0; display: grid; gap: 0.4rem; }
    dl div { display: flex; justify-content: space-between; color: var(--slate); font-variant-numeric: tabular-nums; }
    dd { margin: 0; }
    .grand { border-top: 1.5px solid var(--line); padding-top: 0.6rem; color: var(--ink) !important; font: 650 1.4rem var(--display); }
    .fine { font-size: 0.8rem; }
  `,
})
export class InvoiceNewPage implements OnInit {
  private readonly api = inject(Api);
  private readonly router = inject(Router);
  readonly cita = input<string>();
  readonly paciente = input<string>();
  readonly services = signal<Service[]>([]);
  readonly lines = signal<Line[]>([]);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly appointmentLabel = signal('');
  private readonly version = signal(0);
  type: 'BOLETA' | 'FACTURA' = 'BOLETA';
  customer = { docType: 'DNI', doc: '', name: '', address: '' };
  payment = 'CASH';
  pickService: number | null = null;
  patientId?: number;
  appointmentId?: number;
  private boletaCustomer = { ...this.customer };
  readonly pays = Object.entries(PAY);
  protected readonly money = money;

  readonly totals = computed(() => {
    this.version();
    let subtotal = 0;
    let igv = 0;
    for (const l of this.lines()) {
      const t = Math.round(l.quantity * l.unitPrice * 100) / 100;
      const v = Math.round((t / 1.18) * 100) / 100;
      subtotal += v;
      igv += t - v;
    }
    return { subtotal, igv, total: subtotal + igv };
  });

  async ngOnInit() {
    this.services.set(await this.api.get<Service[]>('treatments'));
    if (this.cita()) {
      const a = await this.api.get<Appointment>(`appointments/${this.cita()}`);
      this.appointmentId = a.id;
      const t = toLima(a.startsAt);
      this.appointmentLabel.set(`${t.date.split('-').reverse().join('/')} a las ${t.time}`);
      if (a.service) this.lines.set([{ serviceId: a.service.id, description: a.service.name, quantity: 1, unitPrice: Number(a.service.price) }]);
      await this.loadPatient(a.patient.id);
    } else if (this.paciente()) {
      await this.loadPatient(Number(this.paciente()));
    }
  }

  private async loadPatient(id: number) {
    const p = await this.api.get<Patient | PatientRow>(`patients/${id}`);
    this.patientId = p.id;
    this.customer = { docType: p.docType === 'PASSPORT' || p.docType === 'CE' ? p.docType : 'DNI', doc: p.docNumber, name: `${p.firstName} ${p.lastName}`, address: '' };
    this.boletaCustomer = { ...this.customer };
  }

  setType(t: 'BOLETA' | 'FACTURA') {
    if (t === this.type) return;
    this.type = t;
    this.customer = t === 'FACTURA' ? { docType: 'RUC', doc: '', name: '', address: '' } : { ...this.boletaCustomer };
  }

  touch() {
    this.version.update((v) => v + 1);
  }

  addService(id: number | null) {
    const s = this.services().find((x) => x.id === id);
    if (s) this.lines.set([...this.lines(), { serviceId: s.id, description: s.name, quantity: 1, unitPrice: Number(s.price) }]);
    setTimeout(() => (this.pickService = null));
  }
  addFree() {
    this.lines.set([...this.lines(), { description: '', quantity: 1, unitPrice: 0 }]);
  }
  remove(i: number) {
    this.lines.set(this.lines().filter((_, j) => j !== i));
  }

  async emit() {
    this.error.set('');
    this.busy.set(true);
    try {
      const inv = await this.api.post<Invoice>('invoices', {
        type: this.type,
        patientId: this.patientId,
        appointmentId: this.appointmentId,
        customer: { ...this.customer, doc: this.customer.docType === 'NONE' ? '-' : this.customer.doc.trim(), address: this.customer.address || undefined },
        items: this.lines().map((l) => ({ ...l, quantity: Number(l.quantity), unitPrice: Number(l.unitPrice) })),
        paymentMethod: this.payment,
      });
      this.router.navigate(['/panel/caja', inv.id]);
    } catch (e) {
      this.error.set(errorMessage(e));
    } finally {
      this.busy.set(false);
    }
  }
}
