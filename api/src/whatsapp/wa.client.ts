import { Injectable, Logger } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { OutMessage } from './wa.types.js';

const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** Cliente mínimo de la WhatsApp Cloud API. Sin token configurado, simula los envíos. */
@Injectable()
export class WaClient {
  private readonly log = new Logger(WaClient.name);

  get simulated() {
    return !process.env.WA_TOKEN || !process.env.WA_PHONE_NUMBER_ID;
  }

  async send(to: string, msg: OutMessage): Promise<{ id: string }> {
    if (this.simulated) return { id: `sim-${Date.now()}-${Math.random().toString(36).slice(2, 8)}` };

    const url = `https://graph.facebook.com/${process.env.WA_API_VERSION ?? 'v27.0'}/${process.env.WA_PHONE_NUMBER_ID}/messages`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.WA_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', to, ...this.payload(msg) }),
      signal: AbortSignal.timeout(15_000),
    });
    const data = (await res.json().catch(() => ({}))) as { messages?: { id: string }[]; error?: { message: string; code: number } };
    if (!res.ok || !data.messages?.[0]) {
      const err = data.error ? `${data.error.code}: ${data.error.message}` : `HTTP ${res.status}`;
      this.log.warn(`Envío a ${to} falló: ${err}`);
      throw new Error(err);
    }
    return { id: data.messages[0].id };
  }

  /** Comprueba X-Hub-Signature-256 = "sha256=" + HMAC-SHA256(cuerpo crudo, app secret). */
  verifySignature(raw: Buffer | undefined, header: string | undefined) {
    const secret = process.env.WA_APP_SECRET;
    if (!secret) return process.env.NODE_ENV !== 'production'; // sin secreto solo se acepta en desarrollo
    if (!raw || !header?.startsWith('sha256=')) return false;
    const expected = Buffer.from(createHmac('sha256', secret).update(raw).digest('hex'));
    const got = Buffer.from(header.slice(7));
    return expected.length === got.length && timingSafeEqual(expected, got);
  }

  private payload(msg: OutMessage) {
    switch (msg.kind) {
      case 'text':
        return { type: 'text', text: { preview_url: false, body: msg.body } };
      case 'buttons':
        return {
          type: 'interactive',
          interactive: {
            type: 'button',
            body: { text: cut(msg.body, 1024) },
            action: { buttons: msg.options.slice(0, 3).map((o) => ({ type: 'reply', reply: { id: o.id, title: cut(o.title, 20) } })) },
          },
        };
      case 'list':
        return {
          type: 'interactive',
          interactive: {
            type: 'list',
            body: { text: cut(msg.body, 4096) },
            action: {
              button: cut(msg.button, 20),
              sections: [{ title: cut(msg.button, 24), rows: msg.options.slice(0, 10).map((o) => ({ id: o.id, title: cut(o.title, 24), ...(o.description ? { description: cut(o.description, 72) } : {}) })) }],
            },
          },
        };
      case 'template':
        return {
          type: 'template',
          template: {
            name: msg.name,
            language: { code: msg.lang },
            ...(msg.params.length ? { components: [{ type: 'body', parameters: msg.params.map((text) => ({ type: 'text', text })) }] } : {}),
          },
        };
    }
  }
}

/** Versión en texto plano (lo que se guarda y se ve en el panel / modo simulación). */
export function renderText(msg: OutMessage): string {
  switch (msg.kind) {
    case 'text':
      return msg.body;
    case 'template':
      return msg.fallback;
    default:
      return `${msg.body}\n\n${msg.options.map((o, i) => `${i + 1}. ${o.title}${o.description ? ` — ${o.description}` : ''}`).join('\n')}`;
  }
}
