import { Body, Controller, Get, HttpCode, NotFoundException, Param, Post, Query, Res } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import type { Response } from 'express';
import { RolesPolicy } from '../auth/roles.policy.js';
import type { SessionUser } from '../auth/auth.types.js';
import { idParam } from '../common/schemas.js';
import { createInvoiceSchema, listInvoicesQuery, voidSchema, type CreateInvoice, type ListInvoices, type VoidInvoice } from './billing.schemas.js';
import { BillingService } from './billing.service.js';

@Controller('invoices')
@Can(RolesPolicy, 'billing')
export class BillingController {
  constructor(private readonly billing: BillingService) {}

  @Get()
  list(@Query({ schema: listInvoicesQuery }) q: ListInvoices) {
    return this.billing.list(q);
  }

  @Get(':id')
  get(@Param('id', { schema: idParam }) id: number) {
    return this.billing.get(id);
  }

  @Get(':id/xml')
  async xml(@Param('id', { schema: idParam }) id: number, @Res() res: Response) {
    const f = await this.billing.files(id);
    if (!f.xml) throw new NotFoundException('Aún no tiene XML');
    res.type('application/xml').attachment(`${f.series}-${f.number}.xml`).send(f.xml);
  }

  @Get(':id/cdr')
  async cdr(@Param('id', { schema: idParam }) id: number, @Res() res: Response) {
    const f = await this.billing.files(id);
    if (!f.cdr) throw new NotFoundException('Aún no tiene CDR');
    res.type('application/zip').attachment(`R-${f.series}-${f.number}.zip`).send(Buffer.from(f.cdr));
  }

  @Post()
  create(@Body({ schema: createInvoiceSchema }) body: CreateInvoice, @CurrentUser() user: SessionUser) {
    return this.billing.create(body, user.id);
  }

  @Post(':id/resend')
  @HttpCode(200)
  resend(@Param('id', { schema: idParam }) id: number) {
    return this.billing.resend(id);
  }

  @Post(':id/void')
  void(@Param('id', { schema: idParam }) id: number, @Body({ schema: voidSchema }) body: VoidInvoice, @CurrentUser() user: SessionUser) {
    return this.billing.void(id, body.reason, user.id);
  }
}
