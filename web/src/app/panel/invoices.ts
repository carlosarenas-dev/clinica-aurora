import { Component, inject, input, OnInit, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Api, type InvoiceRow } from '../core/api';
import { money, todayLima } from '../core/format';
import { INVOICE, INVOICE_TYPE, PAY } from './status';

@Component({
  selector: 'app-invoices',
  imports: [FormsModule, RouterLink, DatePipe],
  template: `
    <div class="page">
      <div class="page-head">
        <div><h1>Caja y comprobantes</h1><p>{{ total() }} comprobantes, {{ money(amount()) }} cobrados en el periodo</p></div>
        <div class="actions"><a class="btn gum" routerLink="nuevo">Emitir comprobante</a></div>
      </div>
      <div class="filters">
        <label class="field"><span>Desde</span><input type="date" [(ngModel)]="from" (ngModelChange)="load()" /></label>
        <label class="field"><span>Hasta</span><input type="date" [(ngModel)]="to" (ngModelChange)="load()" /></label>
        <label class="field"><span>Tipo</span>
          <select [(ngModel)]="type" (ngModelChange)="load()"><option value="">Todos</option><option value="BOLETA">Boletas</option><option value="FACTURA">Facturas</option><option value="NOTA_CREDITO">Notas de crédito</option></select>
        </label>
        <label class="field"><span>Estado</span>
          <select [(ngModel)]="status" (ngModelChange)="load()"><option value="">Todos</option>@for (s of statuses; track s[0]) {<option [value]="s[0]">{{ s[1].label }}</option>}</select>
        </label>
        <label class="field grow"><span>Cliente</span><input type="search" [(ngModel)]="q" (ngModelChange)="load()" placeholder="Nombre o documento" /></label>
      </div>
      <div class="sheet">
        <table class="data stack">
          <thead><tr><th>Comprobante</th><th>Fecha</th><th>Cliente</th><th>Pago</th><th class="num">Total</th><th>SUNAT</th></tr></thead>
          <tbody>
            @for (i of items(); track i.id) {
              <tr class="link" [routerLink]="[i.id]">
                <td class="head nw"><b>{{ i.series }}-{{ i.number }}</b> <span class="muted">{{ invoiceType[i.type] }}</span></td>
                <td class="nw" data-label="Fecha">{{ i.issuedAt | date: 'd MMM, HH:mm' : '-0500' }}</td>
                <td data-label="Cliente">{{ i.customerName }} <span class="muted">{{ i.customerDoc }}</span></td>
                <td class="muted" data-label="Pago">{{ pay[i.paymentMethod] }}</td>
                <td class="num nw" data-label="Total" [class.neg]="i.type === 'NOTA_CREDITO'">{{ i.type === 'NOTA_CREDITO' ? '−' : '' }}{{ money(i.total) }}</td>
                <td class="nw" data-label="SUNAT"><span class="status" [class]="invoice[i.status].tone" [title]="i.sunatMessage ?? ''">{{ invoice[i.status].label }}</span></td>
              </tr>
            } @empty { <tr><td colspan="6" class="empty">No hay comprobantes en este periodo.</td></tr> }
          </tbody>
        </table>
      </div>
    </div>
  `,
  styles: `
    .filters { display: flex; flex-wrap: wrap; gap: 0.75rem; margin-bottom: 1rem; }
    .filters .field { width: 10rem; }
    .filters .grow { flex: 1; min-width: 12rem; }
    .neg { color: var(--bad); }
    .sheet { overflow-x: auto; }
  `,
})
export class InvoicesPage implements OnInit {
  private readonly api = inject(Api);
  readonly estado = input<string>();
  readonly items = signal<InvoiceRow[]>([]);
  readonly total = signal(0);
  readonly amount = signal<string | number>(0);
  from = `${todayLima().slice(0, 7)}-01`;
  to = todayLima();
  type = '';
  status = '';
  q = '';
  readonly statuses = Object.entries(INVOICE);
  protected readonly money = money;
  protected readonly invoice = INVOICE;
  protected readonly invoiceType = INVOICE_TYPE;
  protected readonly pay = PAY;

  ngOnInit() {
    if (this.estado()) { this.status = this.estado()!; this.from = ''; }
    void this.load();
  }

  async load() {
    const r = await this.api.get<{ total: number; items: InvoiceRow[]; amount: string }>('invoices', { from: this.from, to: this.to, type: this.type, status: this.status, q: this.q });
    this.items.set(r.items);
    this.total.set(r.total);
    this.amount.set(r.amount);
  }
}
