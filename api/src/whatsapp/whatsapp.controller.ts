import { Body, Controller, ForbiddenException, Get, Headers, HttpCode, Param, Patch, Post, Query, Req, type RawBodyRequest } from '@nestjs/common';
import { CurrentUser, Public } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { SkipThrottle } from '@nestjs/throttler';
import type { Request } from 'express';
import { z } from 'zod';
import { RolesPolicy } from '../auth/roles.policy.js';
import type { SessionUser } from '../auth/auth.types.js';
import { idParam, phoneStr } from '../common/schemas.js';
import { WaClient } from './wa.client.js';
import { WhatsappService, type WebhookBody } from './whatsapp.service.js';

const statusEnum = z.enum(['BOT', 'OPEN', 'CLOSED']);
const patchSchema = z.object({ status: statusEnum.optional(), patientId: z.number().int().positive().nullable().optional(), assignedToId: z.number().int().positive().nullable().optional() });
const simulateSchema = z.object({ phone: phoneStr, name: z.string().trim().max(60).optional(), text: z.string().trim().max(1000).default(''), choice: z.string().max(60).optional() });

/** Webhook de Meta (público, validado por firma). */
@Public()
@SkipThrottle()
@Controller('whatsapp/webhook')
export class WhatsappWebhookController {
  constructor(
    private readonly wa: WhatsappService,
    private readonly client: WaClient,
  ) {}

  @Get()
  verify(@Query('hub.mode') mode: string, @Query('hub.verify_token') token: string, @Query('hub.challenge') challenge: string) {
    if (mode === 'subscribe' && token && token === process.env.WA_VERIFY_TOKEN) return challenge;
    throw new ForbiddenException();
  }

  @Post()
  @HttpCode(200)
  async receive(@Req() req: RawBodyRequest<Request>, @Headers('x-hub-signature-256') signature: string | undefined, @Body() body: WebhookBody) {
    if (!this.client.verifySignature(req.rawBody, signature)) throw new ForbiddenException('Firma inválida');
    // Se responde 200 rápido; el procesamiento sigue en segundo plano.
    void this.wa.handleWebhook(body).catch(() => undefined);
    return 'EVENT_RECEIVED';
  }
}

/** Bandeja de WhatsApp en el panel. */
@Controller('whatsapp')
@Can(RolesPolicy, 'chat')
export class WhatsappController {
  constructor(private readonly wa: WhatsappService) {}

  @Get('status')
  status() {
    return { simulated: this.wa.simulated };
  }

  @Get('conversations')
  list(@Query('status', { schema: statusEnum.optional() }) status?: 'BOT' | 'OPEN' | 'CLOSED', @Query('q') q?: string) {
    return this.wa.conversations(status, q);
  }

  @Get('conversations/:id')
  messages(@Param('id', { schema: idParam }) id: number) {
    return this.wa.messages(id);
  }

  @Post('conversations/:id/messages')
  reply(@Param('id', { schema: idParam }) id: number, @Body({ schema: z.object({ body: z.string().trim().min(1).max(4000) }) }) b: { body: string }, @CurrentUser() user: SessionUser) {
    return this.wa.reply(id, b.body, user.id);
  }

  @Patch('conversations/:id')
  update(@Param('id', { schema: idParam }) id: number, @Body({ schema: patchSchema }) body: z.infer<typeof patchSchema>) {
    return this.wa.setStatus(id, body);
  }

  /** Solo en modo simulación: hace de paciente escribiendo al WhatsApp de la clínica. */
  @Post('simulate')
  @HttpCode(200)
  async simulate(@Body({ schema: simulateSchema }) b: z.infer<typeof simulateSchema>) {
    if (!this.wa.simulated) throw new ForbiddenException('La simulación solo está disponible sin WhatsApp real configurado');
    await this.wa.receive({ from: b.phone, name: b.name, text: b.text, choice: b.choice });
    return { ok: true };
  }
}
