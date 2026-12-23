import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import QRCode from 'qrcode';
import { ClinicService } from '../clinic/clinic.service.js';
import { limaDayRange } from '../common/time.js';
import { Prisma, type Invoice, type InvoiceItem } from '../generated/prisma/client.js';
import type { InvoiceType } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateInvoice, ListInvoices } from './billing.schemas.js';
import { SunatError } from './sunat/sunat-client.js';
import type { UblDocument } from './sunat/ubl.js';
import { SunatService } from './sunat.service.js';

const TYPE_CODE: Record<InvoiceType, '01' | '03' | '07'> = { FACTURA: '01', BOLETA: '03', NOTA_CREDITO: '07' };
/** Catálogo 06 de SUNAT */
const DOC_CODE = { DNI: '1', CE: '4', RUC: '6', PASSPORT: '7', NONE: '0' } as const;

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const r4 = (n: number) => Math.round((n + Number.EPSILON) * 10000) / 10000;
const num = (d: Prisma.Decimal | number) => Number(d);

type FullInvoice = Invoice & { items: InvoiceItem[]; refInvoice: Invoice | null };

@Injectable()
export class BillingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clinic: ClinicService,
    private readonly sunat: SunatService,
  ) {}

  async list(q: ListInvoices) {
    const size = 30;
    const where: Prisma.InvoiceWhereInput = {
      ...(q.type ? { type: q.type } : {}),
      ...(q.status ? { status: q.status } : {}),
      ...(q.from || q.to ? { issuedAt: { ...(q.from ? { gte: limaDayRange(q.from).start } : {}), ...(q.to ? { lt: limaDayRange(q.to).end } : {}) } } : {}),
      ...(q.q ? { OR: [{ customerName: { contains: q.q, mode: 'insensitive' } }, { customerDoc: { startsWith: q.q } }, { series: q.q.split('-')[0]?.toUpperCase() }] } : {}),
    };
    const [total, items, sum] = await Promise.all([
      this.prisma.invoice.count({ where }),
      this.prisma.invoice.findMany({
        where,
        orderBy: { issuedAt: 'desc' },
        skip: (q.page - 1) * size,
        take: size,
        omit: { xml: true, cdr: true },
      }),
      this.prisma.invoice.aggregate({ where: { ...where, type: { not: 'NOTA_CREDITO' }, status: { in: ['ACCEPTED', 'OBSERVED', 'PENDING'] } }, _sum: { total: true } }),
    ]);
    return { total, page: q.page, size, items, amount: sum._sum.total ?? 0 };
  }

  async get(id: number) {
    const inv = await this.prisma.invoice.findUnique({
      where: { id },
      include: { items: true, refInvoice: { select: { series: true, number: true, type: true } }, creditNotes: { select: { id: true, series: true, number: true, status: true } }, issuedBy: { select: { firstName: true, lastName: true } } },
      omit: { xml: true, cdr: true },
    });
    if (!inv) throw new NotFoundException('Comprobante no encontrado');
    const clinic = await this.clinic.get();
    return { ...inv, qr: await this.qr(clinic.ruc, inv), clinic };
  }

  async files(id: number) {
    const inv = await this.prisma.invoice.findUnique({ where: { id }, select: { xml: true, cdr: true, series: true, number: true, type: true } });
    if (!inv) throw new NotFoundException('Comprobante no encontrado');
    return inv;
  }

  async create(input: CreateInvoice, userId: number) {
    const lines = input.items.map((it) => {
      const total = r2(it.quantity * it.unitPrice);
      const lineValue = r2(total / 1.18);
      return {
        serviceId: it.serviceId, description: it.description, quantity: it.quantity,
        unitPrice: r4(it.unitPrice), unitValue: r4(it.unitPrice / 1.18), lineValue, igv: r2(total - lineValue), total,
      };
    });
    const subtotal = r2(lines.reduce((a, l) => a + l.lineValue, 0));
    const igv = r2(lines.reduce((a, l) => a + l.igv, 0));
    const total = r2(subtotal + igv);
    if (input.type === 'BOLETA' && total > 700 && input.customer.docType === 'NONE') {
      throw new BadRequestException('Boletas mayores a S/ 700 requieren documento del cliente');
    }
    const codes = await this.serviceCodes(lines.map((l) => l.serviceId));

    const invoice = await this.prisma.$transaction(async (tx) => {
      const series = await this.nextNumber(tx, input.type === 'FACTURA' ? 'F001' : 'B001');
      return tx.invoice.create({
        data: {
          type: input.type, series: series.series, number: series.number,
          customerDocType: DOC_CODE[input.customer.docType], customerDoc: input.customer.doc,
          customerName: input.customer.name, customerAddress: input.customer.address,
          subtotal, igv, total, paymentMethod: input.paymentMethod,
          patientId: input.patientId, appointmentId: input.appointmentId, issuedById: userId,
          items: {
            create: lines.map((l) => ({
              serviceId: l.serviceId, code: l.serviceId ? codes.get(l.serviceId) : null, description: l.description,
              quantity: l.quantity, unitValue: l.unitValue, unitPrice: l.unitPrice, lineValue: l.lineValue, igv: l.igv,
            })),
          },
        },
        include: { items: true, refInvoice: true },
      });
    });
    // El comprobante no toca el estado de la cita: «Atendida» lo decide el odontólogo al terminar la consulta.
    return this.signAndSend(invoice);
  }

  /** Reintenta el envío de un comprobante con error de comunicación o excepción. */
  async resend(id: number) {
    const inv = await this.prisma.invoice.findUnique({ where: { id }, include: { items: true, refInvoice: true } });
    if (!inv) throw new NotFoundException('Comprobante no encontrado');
    if (!['DRAFT', 'ERROR'].includes(inv.status)) throw new BadRequestException('Solo se reenvían comprobantes con error');
    return this.signAndSend(inv);
  }

  /** Anula con una nota de crédito por el total (catálogo 09, código 01). */
  async void(id: number, reason: string, userId: number) {
    const ref = await this.prisma.invoice.findUnique({ where: { id }, include: { items: true, creditNotes: true } });
    if (!ref) throw new NotFoundException('Comprobante no encontrado');
    if (ref.type === 'NOTA_CREDITO') throw new BadRequestException('No se puede anular una nota de crédito');
    if (!['ACCEPTED', 'OBSERVED'].includes(ref.status)) throw new BadRequestException('Solo se anulan comprobantes aceptados por SUNAT');
    if (ref.creditNotes.some((c) => c.status !== 'REJECTED')) throw new BadRequestException('Ya tiene una nota de crédito');

    const note = await this.prisma.$transaction(async (tx) => {
      const s = await this.nextNumber(tx, ref.type === 'FACTURA' ? 'FC01' : 'BC01');
      return tx.invoice.create({
        data: {
          type: 'NOTA_CREDITO', series: s.series, number: s.number,
          customerDocType: ref.customerDocType, customerDoc: ref.customerDoc, customerName: ref.customerName, customerAddress: ref.customerAddress,
          subtotal: ref.subtotal, igv: ref.igv, total: ref.total, paymentMethod: ref.paymentMethod,
          refInvoiceId: ref.id, creditReason: `01|${reason.toUpperCase()}`, patientId: ref.patientId, issuedById: userId,
          items: { create: ref.items.map(({ id: _id, invoiceId: _inv, ...it }) => it) },
        },
        include: { items: true, refInvoice: true },
      });
    });
    return this.signAndSend(note);
  }

  private async signAndSend(inv: FullInvoice) {
    const clinic = await this.clinic.get();
    const doc = this.toUbl(inv, clinic);
    const { xml, digest } = inv.xml && inv.digestValue ? { xml: inv.xml, digest: inv.digestValue } : this.sunat.signDocument(doc);
    await this.prisma.invoice.update({ where: { id: inv.id }, data: { xml, digestValue: digest } });

    let data: Prisma.InvoiceUpdateInput;
    try {
      const cdr = await this.sunat.send(clinic.ruc, doc, xml);
      data = {
        status: SunatService.statusFor(cdr), sunatCode: cdr.code,
        sunatMessage: [cdr.description, ...cdr.notes].filter(Boolean).join(' · '), cdr: new Uint8Array(cdr.zip),
      };
    } catch (e) {
      const err = e instanceof SunatError ? e : new SunatError('red', (e as Error).message);
      data = { status: SunatService.statusFor(err), sunatCode: err.code, sunatMessage: err.message };
    }
    await this.prisma.invoice.update({ where: { id: inv.id }, data });
    // Nota de crédito aceptada (al primer envío o en un reenvío): el comprobante que anula queda anulado.
    if (inv.refInvoiceId && (data.status === 'ACCEPTED' || data.status === 'OBSERVED')) {
      await this.prisma.invoice.update({ where: { id: inv.refInvoiceId }, data: { status: 'VOIDED' } });
    }
    return this.get(inv.id);
  }

  private toUbl(inv: FullInvoice, clinic: Awaited<ReturnType<ClinicService['get']>>): UblDocument {
    const [reasonCode, reason] = (inv.creditReason ?? '01|ANULACION DE LA OPERACION').split('|');
    return {
      typeCode: TYPE_CODE[inv.type], series: inv.series, number: inv.number, issuedAt: inv.issuedAt, currency: inv.currency,
      supplier: clinic,
      customer: { docType: inv.customerDocType, doc: inv.customerDoc, name: inv.customerName, address: inv.customerAddress },
      subtotal: num(inv.subtotal), igv: num(inv.igv), total: num(inv.total),
      lines: inv.items.map((i) => ({
        code: i.code, description: i.description, unit: i.unit, quantity: num(i.quantity),
        unitValue: num(i.unitValue), unitPrice: num(i.unitPrice), lineValue: num(i.lineValue), igv: num(i.igv),
      })),
      reference: inv.refInvoice
        ? { typeCode: TYPE_CODE[inv.refInvoice.type] as '01' | '03', id: `${inv.refInvoice.series}-${inv.refInvoice.number}`, reasonCode, reason }
        : undefined,
    };
  }

  /** Correlativo atómico: UPDATE … RETURNING bloquea la fila de la serie hasta el commit. */
  private async nextNumber(tx: Prisma.TransactionClient, series: string) {
    const rows = await tx.$queryRaw<{ next: number }[]>`UPDATE "InvoiceSeries" SET "next" = "next" + 1 WHERE "series" = ${series} RETURNING "next" - 1 AS "next"`;
    if (!rows.length) throw new BadRequestException(`No existe la serie ${series}`);
    return { series, number: Number(rows[0].next) };
  }

  private async serviceCodes(ids: (number | undefined)[]) {
    const list = ids.filter((x): x is number => !!x);
    const rows = list.length ? await this.prisma.service.findMany({ where: { id: { in: list } }, select: { id: true, code: true } }) : [];
    return new Map(rows.map((r) => [r.id, r.code]));
  }

  /** QR de la representación impresa: RUC|TIPO|SERIE|NUMERO|IGV|TOTAL|FECHA|TIPODOC|NUMDOC|HASH */
  private qr(ruc: string, inv: Pick<Invoice, 'type' | 'series' | 'number' | 'igv' | 'total' | 'issuedAt' | 'customerDocType' | 'customerDoc' | 'digestValue'>) {
    const date = new Date(inv.issuedAt.getTime() - 5 * 3600_000).toISOString().slice(0, 10);
    const text = [ruc, TYPE_CODE[inv.type], inv.series, inv.number, num(inv.igv).toFixed(2), num(inv.total).toFixed(2), date, inv.customerDocType, inv.customerDoc, inv.digestValue ?? ''].join('|');
    return QRCode.toDataURL(text, { margin: 1, width: 180 });
  }
}
