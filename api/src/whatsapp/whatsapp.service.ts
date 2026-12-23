import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { BotService } from './bot.service.js';
import { renderText, WaClient } from './wa.client.js';
import type { BotState, Inbound, OutMessage } from './wa.types.js';

const DAY = 24 * 3600_000;

@Injectable()
export class WhatsappService {
  private readonly log = new Logger(WhatsappService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly client: WaClient,
    private readonly bot: BotService,
  ) {}

  get simulated() {
    return this.client.simulated;
  }

  // ── Entrantes ──

  /** Procesa el cuerpo del webhook de Meta. */
  async handleWebhook(body: WebhookBody) {
    for (const entry of body.entry ?? []) {
      for (const change of entry.changes ?? []) {
        const v = change.value;
        if (!v) continue;
        for (const st of v.statuses ?? []) {
          await this.prisma.waMessage.updateMany({ where: { waId: st.id }, data: { status: st.status, error: st.errors?.[0]?.title ?? null } });
        }
        const names = new Map((v.contacts ?? []).map((c) => [c.wa_id, c.profile?.name]));
        for (const m of v.messages ?? []) {
          if (!m.from) continue;
          const reply = m.interactive?.button_reply ?? m.interactive?.list_reply ?? (m.button ? { id: m.button.payload, title: m.button.text } : undefined);
          const text = m.text?.body ?? reply?.title ?? (m.type ? `[${m.type}]` : '');
          await this.receive({ waId: m.id, from: m.from, name: names.get(m.from), text, choice: reply?.id });
        }
      }
    }
  }

  async receive(msg: Inbound) {
    if (msg.waId && (await this.prisma.waMessage.count({ where: { waId: msg.waId } }))) return; // Meta reintenta webhooks
    const conv = await this.conversation(msg.from, msg.name);
    await this.prisma.waMessage.create({ data: { conversationId: conv.id, direction: 'IN', body: msg.text, waId: msg.waId, type: msg.choice ? 'interactive' : 'text' } });
    const now = new Date();
    const updated = await this.prisma.waConversation.update({
      where: { id: conv.id },
      data: { lastMessageAt: now, lastInboundAt: now, unread: { increment: 1 }, ...(conv.status === 'CLOSED' ? { status: 'BOT', botState: { step: 'menu' } } : {}) },
    });

    if (updated.status !== 'BOT') return; // la atiende una persona desde el panel
    const result = await this.bot.handle(updated, msg);
    await this.prisma.waConversation.update({
      where: { id: conv.id },
      data: {
        botState: (result.state ?? { step: 'menu' }) as unknown as Prisma.InputJsonValue,
        ...(result.patientId ? { patientId: result.patientId } : {}),
        ...(result.handoff ? { status: 'OPEN' } : { unread: 0 }), // lo resuelto por el bot no queda como pendiente
      },
    });
    for (const r of result.replies) await this.deliver(conv.id, conv.phone, r);
  }

  // ── Salientes ──

  /** Envía y guarda un mensaje. Respeta la ventana de 24 h: fuera de ella solo plantillas. */
  async deliver(conversationId: number, phone: string, msg: OutMessage, sentById?: number) {
    const conv = await this.prisma.waConversation.findUnique({ where: { id: conversationId }, select: { lastInboundAt: true } });
    const windowOpen = !!conv?.lastInboundAt && Date.now() - conv.lastInboundAt.getTime() < DAY;
    if (!windowOpen && msg.kind !== 'template' && !this.client.simulated) {
      throw new BadRequestException('Pasaron más de 24 h desde el último mensaje del paciente: solo se pueden enviar plantillas aprobadas.');
    }
    const body = renderText(msg);
    let waId: string | null = null;
    let status = 'sent';
    let error: string | null = null;
    try {
      waId = (await this.client.send(phone, msg)).id;
    } catch (e) {
      status = 'failed';
      error = (e as Error).message;
    }
    const saved = await this.prisma.waMessage.create({
      data: { conversationId, direction: 'OUT', type: msg.kind === 'text' ? 'text' : msg.kind, body, waId, status, error, sentById },
      include: { sentBy: { select: { firstName: true, lastName: true } } },
    });
    await this.prisma.waConversation.update({ where: { id: conversationId }, data: { lastMessageAt: new Date() } });
    return saved;
  }

  /** Mensaje del sistema a un teléfono (avisos de citas). Si no hay ventana abierta usa la plantilla, si existe. */
  async notify(phone: string, text: OutMessage, template?: { params: string[] }) {
    const conv = await this.conversation(phone);
    if (text.kind === 'buttons' || text.kind === 'list') {
      // Que un "1" escrito a mano responda a este aviso y no al menú anterior.
      const state: BotState = { step: 'menu', options: text.options.map((o) => o.id) };
      await this.prisma.waConversation.update({ where: { id: conv.id }, data: { botState: state as unknown as Prisma.InputJsonValue } });
    }
    const windowOpen = !!conv.lastInboundAt && Date.now() - conv.lastInboundAt.getTime() < DAY;
    if (windowOpen || this.client.simulated) return this.deliver(conv.id, phone, text);
    const name = process.env.WA_REMINDER_TEMPLATE;
    if (!name || !template) {
      this.log.warn(`Sin ventana de 24 h ni plantilla para ${phone}: aviso no enviado`);
      return null;
    }
    return this.deliver(conv.id, phone, { kind: 'template', name, lang: process.env.WA_TEMPLATE_LANG ?? 'es', params: template.params, fallback: renderText(text) });
  }

  // ── Panel ──

  conversations(status?: 'BOT' | 'OPEN' | 'CLOSED', q?: string) {
    return this.prisma.waConversation.findMany({
      where: {
        ...(status ? { status } : {}),
        ...(q ? { OR: [{ phone: { contains: q } }, { name: { contains: q, mode: 'insensitive' } }, { patient: { lastName: { contains: q, mode: 'insensitive' } } }] } : {}),
      },
      orderBy: { lastMessageAt: 'desc' },
      take: 100,
      include: {
        patient: { select: { id: true, firstName: true, lastName: true } },
        assignedTo: { select: { id: true, firstName: true } },
        messages: { orderBy: { createdAt: 'desc' }, take: 1, select: { body: true, direction: true, createdAt: true } },
      },
      omit: { botState: true },
    });
  }

  async messages(id: number) {
    const conv = await this.prisma.waConversation.findUnique({
      where: { id },
      include: { patient: { select: { id: true, firstName: true, lastName: true, docNumber: true } } },
      omit: { botState: true },
    });
    if (!conv) throw new NotFoundException('Conversación no encontrada');
    const [messages] = await Promise.all([
      this.prisma.waMessage.findMany({ where: { conversationId: id }, orderBy: { createdAt: 'asc' }, take: 300, include: { sentBy: { select: { firstName: true, lastName: true } } } }),
      this.prisma.waConversation.update({ where: { id }, data: { unread: 0 } }),
    ]);
    const windowOpen = !!conv.lastInboundAt && Date.now() - conv.lastInboundAt.getTime() < DAY;
    return { conversation: conv, messages, windowOpen: windowOpen || this.client.simulated };
  }

  async reply(id: number, body: string, userId: number) {
    const conv = await this.prisma.waConversation.findUnique({ where: { id } });
    if (!conv) throw new NotFoundException('Conversación no encontrada');
    // Al responder una persona, el bot deja de intervenir.
    if (conv.status !== 'OPEN') await this.prisma.waConversation.update({ where: { id }, data: { status: 'OPEN', assignedToId: userId } });
    return this.deliver(id, conv.phone, { kind: 'text', body }, userId);
  }

  async setStatus(id: number, data: { status?: 'BOT' | 'OPEN' | 'CLOSED'; patientId?: number | null; assignedToId?: number | null }) {
    return this.prisma.waConversation.update({
      where: { id },
      data: { ...data, ...(data.status === 'BOT' || data.status === 'CLOSED' ? { botState: { step: 'menu' }, unread: 0 } : {}) },
      omit: { botState: true },
    });
  }

  private async conversation(phone: string, name?: string) {
    const existing = await this.prisma.waConversation.findUnique({ where: { phone } });
    if (existing) {
      if (name && name !== existing.name) return this.prisma.waConversation.update({ where: { id: existing.id }, data: { name } });
      return existing;
    }
    const patient = await this.prisma.patient.findFirst({ where: { phone }, select: { id: true } });
    return this.prisma.waConversation.create({ data: { phone, name, patientId: patient?.id, botState: { step: 'menu' } satisfies BotState as unknown as Prisma.InputJsonValue } });
  }
}

export interface WebhookBody {
  object?: string;
  entry?: {
    changes?: {
      field?: string;
      value?: {
        contacts?: { wa_id: string; profile?: { name?: string } }[];
        messages?: {
          id: string;
          from?: string;
          type?: string;
          text?: { body: string };
          interactive?: { type: string; button_reply?: { id: string; title: string }; list_reply?: { id: string; title: string } };
          button?: { payload: string; text: string };
        }[];
        statuses?: { id: string; status: string; errors?: { title?: string }[] }[];
      };
    }[];
  }[];
}
