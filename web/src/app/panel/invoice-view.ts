import { Component, computed, inject, input, OnInit, signal } from '@angular/core';
import { DatePipe, LowerCasePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { Api, type Invoice } from '../core/api';
import { errorMessage, money } from '../core/format';
import { INVOICE, PAY } from './status';

const TITLE: Record<string, string> = { FACTURA: 'Factura electrónica', BOLETA: 'Boleta de venta electrónica', NOTA_CREDITO: 'Nota de crédito electrónica' };
const DOC: Record<string, string> = { '1': 'DNI', '4': 'C.E.', '6': 'RUC', '7': 'Pasaporte', '0': 'Doc.' };

@Component({
  selector: 'app-invoice-view',
  imports: [RouterLink, DatePipe, LowerCasePipe],
  template: `
    @if (inv(); as i) {
      <div class="page">
        <a routerLink="/panel/caja" class="back no-print">Caja y comprobantes</a>
        <div class="page-head no-print">
          <div>
            <h1>{{ i.series }}-{{ i.number }}</h1>
            <p><span class="status" [class]="status[i.status].tone">{{ status[i.status].label }}</span> {{ i.sunatMessage }}</p>
          </div>
          <div class="actions">
            <button class="btn" type="button" (click)="print()">Imprimir</button>
            @if (i.digestValue) { <button class="btn ghost" type="button" (click)="download('xml')">XML</button> }
            @if (i.sunatCode && (i.status === 'ACCEPTED' || i.status === 'OBSERVED')) { <button class="btn ghost" type="button" (click)="download('cdr')">CDR</button> }
            @if (i.status === 'ERROR' || i.status === 'DRAFT') { <button class="btn gum" type="button" [disabled]="busy()" (click)="resend()">Reenviar a SUNAT</button> }
            @if (canVoid()) { <button class="btn danger" type="button" [disabled]="busy()" (click)="voidIt()">Anular con nota de crédito</button> }
          </div>
        </div>
        @if (error()) { <p class="error-text no-print">{{ error() }}</p> }
        @if (i.creditNotes.length) {
          <p class="no-print note">Anulado por @for (c of i.creditNotes; track c.id) {<a [routerLink]="['/panel/caja', c.id]">{{ c.series }}-{{ c.number }}</a> }</p>
        }

        <article class="ticket">
          <header>
            <strong class="trade">{{ i.clinic.tradeName }}</strong>
            <span>{{ i.clinic.legalName }}</span>
            <span>{{ i.clinic.address }}</span>
            <span>RUC {{ i.clinic.ruc }}</span>
            <div class="box">
              <span>{{ title[i.type] }}</span>
              <strong>{{ i.series }}-{{ pad(i.number) }}</strong>
            </div>
          </header>
          <dl class="meta">
            <div><dt>Fecha</dt><dd>{{ i.issuedAt | date: 'dd/MM/y HH:mm' : '-0500' }}</dd></div>
            <div><dt>Cliente</dt><dd>{{ i.customerName }}</dd></div>
            <div><dt>{{ doc[i.customerDocType] }}</dt><dd>{{ i.customerDoc }}</dd></div>
            @if (i.customerAddress) { <div><dt>Dirección</dt><dd>{{ i.customerAddress }}</dd></div> }
            @if (i.refInvoice) { <div><dt>Modifica a</dt><dd>{{ i.refInvoice.series }}-{{ i.refInvoice.number }}</dd></div><div><dt>Motivo</dt><dd>{{ reason() }}</dd></div> }
          </dl>
          <table>
            <thead><tr><th>Cant.</th><th>Descripción</th><th class="num">P. unit.</th><th class="num">Importe</th></tr></thead>
            <tbody>
              @for (l of i.items; track l.id) {
                <tr><td>{{ +l.quantity }}</td><td>{{ l.description }}</td><td class="num">{{ (+l.unitPrice).toFixed(2) }}</td><td class="num">{{ (+l.quantity * +l.unitPrice).toFixed(2) }}</td></tr>
              }
            </tbody>
          </table>
          <dl class="sum">
            <div><dt>Op. gravada</dt><dd>{{ money(i.subtotal) }}</dd></div>
            <div><dt>IGV 18 %</dt><dd>{{ money(i.igv) }}</dd></div>
            <div class="grand"><dt>Total</dt><dd>{{ money(i.total) }}</dd></div>
          </dl>
          <p class="pay">Pago: {{ pay[i.paymentMethod] }}. Atendió: {{ i.issuedBy.firstName }} {{ i.issuedBy.lastName }}</p>
          <footer>
            <img [src]="i.qr" alt="Código QR del comprobante" width="120" height="120" />
            <p>Representación impresa de la {{ title[i.type] | lowercase }}.<br />Código hash: {{ i.digestValue }}<br />Consulta su validez en sunat.gob.pe</p>
          </footer>
        </article>
      </div>
    }
  `,
  styles: `
    .back { font-size: 0.88rem; color: var(--slate); text-decoration: none; display: inline-block; margin-bottom: 0.5rem; }
    .back::before { content: '‹ '; }
    .page-head p { display: flex; gap: 0.5rem; align-items: center; flex-wrap: wrap; }
    .note { margin-bottom: 1rem; }
    .ticket { width: min(420px, 100%); background: var(--white); border: 1px solid var(--line); padding: 1.5rem 1.4rem; font-size: 0.85rem; color: #111; margin: 0 auto 0 0; }
    .ticket header { display: grid; justify-items: center; text-align: center; gap: 0.1rem; }
    .trade { font: 700 1.3rem var(--display); color: var(--ink); }
    .box { border: 1.5px solid #111; padding: 0.4rem 1rem; margin-top: 0.6rem; display: grid; gap: 0.1rem; text-transform: uppercase; font-size: 0.78rem; }
    .box strong { font-size: 1rem; }
    .meta, .sum { margin: 1rem 0 0; display: grid; gap: 0.15rem; }
    .meta div, .sum div { display: grid; grid-template-columns: 6.5rem 1fr; }
    .sum div { grid-template-columns: 1fr auto; }
    dt { color: #555; }
    dd { margin: 0; }
    table { width: 100%; border-collapse: collapse; margin-top: 1rem; }
    th { text-align: left; border-bottom: 1px dashed #999; padding: 0.3rem 0.2rem; font-weight: 600; }
    td { padding: 0.3rem 0.2rem; vertical-align: top; }
    .num { text-align: right; font-variant-numeric: tabular-nums; }
    .sum { border-top: 1px dashed #999; padding-top: 0.5rem; }
    .grand { font-weight: 700; font-size: 1rem; }
    .pay { margin-top: 0.75rem; color: #555; }
    footer { display: flex; gap: 0.75rem; align-items: center; margin-top: 1rem; border-top: 1px dashed #999; padding-top: 0.75rem; }
    footer p { font-size: 0.72rem; color: #555; word-break: break-all; }
    @media print {
      .no-print { display: none !important; }
      .page { padding: 0; }
      .ticket { border: 0; margin: 0; }
    }
  `,
})
export class InvoiceViewPage implements OnInit {
  private readonly api = inject(Api);
  readonly id = input.required<string>();
  readonly inv = signal<Invoice | null>(null);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly canVoid = computed(() => {
    const i = this.inv();
    return !!i && i.type !== 'NOTA_CREDITO' && (i.status === 'ACCEPTED' || i.status === 'OBSERVED') && !i.creditNotes.some((c) => c.status !== 'REJECTED');
  });
  readonly reason = computed(() => this.inv()?.creditReason?.split('|')[1] ?? '');
  protected readonly money = money;
  protected readonly status = INVOICE;
  protected readonly pay = PAY;
  protected readonly title = TITLE;
  protected readonly doc = DOC;
  pad = (n: number) => String(n).padStart(8, '0');

  async ngOnInit() {
    await this.load();
  }
  async load() {
    this.inv.set(await this.api.get<Invoice>(`invoices/${this.id()}`));
  }
  print() {
    window.print();
  }
  download(kind: 'xml' | 'cdr') {
    const i = this.inv()!;
    this.api.blob(`invoices/${i.id}/${kind}`).subscribe((b) => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(b);
      a.download = kind === 'xml' ? `${i.series}-${i.number}.xml` : `R-${i.series}-${i.number}.zip`;
      a.click();
      URL.revokeObjectURL(a.href);
    });
  }
  async resend() {
    await this.run(() => this.api.post<Invoice>(`invoices/${this.id()}/resend`).then((r) => this.inv.set(r)));
  }
  async voidIt() {
    const reason = prompt('Motivo de la anulación', 'ANULACION DE LA OPERACION');
    if (!reason) return;
    await this.run(async () => {
      await this.api.post<Invoice>(`invoices/${this.id()}/void`, { reason });
      await this.load();
    });
  }
  private async run(fn: () => Promise<unknown>) {
    this.busy.set(true);
    this.error.set('');
    try {
      await fn();
    } catch (e) {
      this.error.set(errorMessage(e));
    } finally {
      this.busy.set(false);
    }
  }
}
