import { Injectable, Logger } from '@nestjs/common';
import { AppointmentsService } from '../appointments/appointments.service.js';
import { ClinicService } from '../clinic/clinic.service.js';
import { limaDateTime, toLima } from '../common/time.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { BotState, Inbound, OutMessage } from './wa.types.js';

const DAYS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

export function prettyDate(date: string) {
  const d = limaDateTime(date, '12:00');
  const { weekday } = toLima(d);
  return `${DAYS[weekday]} ${Number(date.slice(8, 10))} ${MONTHS[Number(date.slice(5, 7)) - 1]}`;
}

interface Conv {
  id: number;
  phone: string;
  name: string | null;
  patientId: number | null;
  botState: unknown;
}

export interface BotResult {
  replies: OutMessage[];
  state: BotState | null;
  handoff?: boolean;
  patientId?: number;
}

const MENU_WORDS = /^(hola|buen[oa]s?|menu|menú|inicio|0|volver|hi)\b/i;

/** Asistente automático: citas del paciente, información y derivación a recepción (que es quien agenda). */
@Injectable()
export class BotService {
  private readonly log = new Logger(BotService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly clinic: ClinicService,
    private readonly appointments: AppointmentsService,
  ) {}

  async handle(conv: Conv, msg: Inbound): Promise<BotResult> {
    const state = (conv.botState as BotState | null) ?? { step: 'menu' };
    const choice = this.resolveChoice(msg, state);

    // Respuestas a los botones de recordatorio: funcionan en cualquier paso.
    if (choice?.startsWith('rc:') || choice?.startsWith('rx:') || choice?.startsWith('rp:')) return this.reminderAnswer(conv, choice);
    if (!choice && MENU_WORDS.test(msg.text.trim())) return this.menu(conv);

    try {
      switch (state.step) {
        case 'menu':
          return await this.onMenu(conv, choice, msg);
        case 'my_appt':
          return await this.onMyAppointment(conv, state, choice);
        case 'appt_action':
          return await this.onAppointmentAction(conv, state, choice);
        default:
          return this.menu(conv);
      }
    } catch (e) {
      this.log.warn(`Bot: ${(e as Error).message}`);
      return { replies: [{ kind: 'text', body: `No pude completar eso: ${(e as Error).message}. Escribe *menú* para empezar de nuevo.` }], state: { step: 'menu' } };
    }
  }

  // ── Menú ──
  async menu(conv: Conv, prefix?: string): Promise<BotResult> {
    const c = await this.clinic.get();
    const hello = prefix ?? `¡Hola${conv.name ? ` ${conv.name.split(' ')[0]}` : ''}! Soy el asistente de *${c.tradeName}*. ¿En qué te ayudo?`;
    const options = [
      { id: 'm:book', title: 'Pedir una cita' },
      { id: 'm:mine', title: 'Mis citas' },
      { id: 'm:prices', title: 'Servicios y precios' },
      { id: 'm:info', title: 'Horario y ubicación' },
      { id: 'm:human', title: 'Hablar con una persona' },
    ];
    return { replies: [{ kind: 'list', body: hello, button: 'Ver opciones', options }], state: { step: 'menu', options: options.map((o) => o.id) } };
  }

  private async onMenu(conv: Conv, choice: string | undefined, msg: Inbound): Promise<BotResult> {
    switch (choice) {
      case 'm:book':
        // Las citas las agenda recepción: pide los datos del paciente y el pago que separa la hora.
        return {
          replies: [{
            kind: 'text',
            body: 'Con gusto. Te paso con recepción para agendarte. Ve escribiéndonos:\n\n• Tu nombre completo y DNI\n• Qué tratamiento necesitas o qué te molesta\n• Qué días y horas te acomodan\n\nPara separar la hora te pediremos el pago de la consulta por Yape, Plin o transferencia.',
          }],
          state: { step: 'menu' },
          handoff: true,
        };
      case 'm:mine':
        return this.myAppointments(conv);
      case 'm:prices': {
        const list = await this.prisma.service.findMany({ where: { active: true, showOnWeb: true }, orderBy: { name: 'asc' } });
        const body = `*Servicios y precios*\n\n${list.map((s) => `• ${s.name}: S/ ${Number(s.price).toFixed(2)}`).join('\n')}\n\nLos precios incluyen IGV. El diagnóstico define el tratamiento final.`;
        return this.withMenu(conv, body);
      }
      case 'm:info': {
        const c = await this.clinic.get();
        const body = `*${c.tradeName}*\nDirección: ${c.address}, ${c.district}\nHorario: lunes a sábado, ${c.openingHour} a ${c.closingHour}${c.phone ? `\nTeléfono: ${c.phone}` : ''}`;
        return this.withMenu(conv, body);
      }
      case 'm:human':
        return {
          replies: [{ kind: 'text', body: 'Listo, te comunico con una persona del equipo. Te responderemos por aquí en breve.' }],
          state: { step: 'menu' },
          handoff: true,
        };
      default:
        // Texto libre que el bot no entiende: se ofrece el menú (y la persona puede pedir ayuda humana).
        if (msg.text.trim().length > 25) {
          return this.menu(conv, 'Gracias por escribirnos. Puedo ayudarte con estas opciones, o elige *Hablar con una persona*:');
        }
        return this.menu(conv);
    }
  }

  private async withMenu(conv: Conv, body: string): Promise<BotResult> {
    const menu = await this.menu(conv, '¿Algo más?');
    return { replies: [{ kind: 'text', body }, ...menu.replies], state: menu.state };
  }

  // ── Mis citas ──
  private async myAppointments(conv: Conv): Promise<BotResult> {
    if (!conv.patientId) return this.withMenu(conv, 'No encuentro citas asociadas a este número. Si diste otro teléfono, elige *Hablar con una persona*.');
    const list = await this.appointments.upcomingForPatient(conv.patientId);
    if (!list.length) return this.withMenu(conv, 'No tienes citas próximas. Elige *Pedir una cita* y recepción te agenda.');
    const options = list.map((a) => {
      const t = toLima(a.startsAt);
      return { id: `a:${a.id}`, title: `${prettyDate(t.date)} ${t.time}`, description: `${a.service?.name ?? 'Cita'} · ${a.paidAt ? 'pagada' : 'falta el pago'}` };
    });
    return {
      replies: [{ kind: 'list', body: 'Tus próximas citas:', button: 'Ver citas', options }],
      state: { step: 'my_appt', options: options.map((o) => o.id) },
    };
  }

  private async onMyAppointment(conv: Conv, state: BotState, choice?: string): Promise<BotResult> {
    if (!choice?.startsWith('a:')) return this.repeat(state, 'Elige una cita de la lista.');
    const id = Number(choice.slice(2));
    const options = [{ id: `rc:${id}`, title: 'Confirmo asistencia' }, { id: `rx:${id}`, title: 'Cambiar o cancelar' }, { id: 'm:back', title: 'Volver' }];
    return { replies: [{ kind: 'buttons', body: '¿Qué deseas hacer con esta cita?', options }], state: { step: 'appt_action', options: options.map((o) => o.id) } };
  }

  private async onAppointmentAction(conv: Conv, state: BotState, choice?: string): Promise<BotResult> {
    if (choice === 'm:back') return this.menu(conv);
    return this.repeat(state, 'Elige una opción.');
  }

  /**
   * Botones de los avisos y recordatorios:
   * rc = confirma que asiste (no toca el pago) · rp = ya pagó, manda el voucher (pasa a recepción)
   * rx = quiere cambiar o cancelar: si no pagó se cancela; si pagó lo resuelve recepción (reprogramar o devolver).
   */
  private async reminderAnswer(conv: Conv, choice: string): Promise<BotResult> {
    const id = Number(choice.slice(3));
    const appt = await this.prisma.appointment.findFirst({ where: { id, patientId: conv.patientId ?? -1 } });
    if (!appt || !['PENDING', 'CONFIRMED'].includes(appt.status)) return this.withMenu(conv, 'Esa cita ya no está activa.');
    const t = toLima(appt.startsAt);
    const when = `${prettyDate(t.date)} a las ${t.time}`;
    if (choice.startsWith('rc:')) {
      await this.appointments.patientConfirm(id);
      const tail = appt.paidAt ? '' : '\n\nRecuerda que la hora queda separada cuando recibimos el pago.';
      return this.withMenu(conv, `¡Gracias! Te esperamos el ${when}.${tail}`);
    }
    if (choice.startsWith('rp:')) {
      return {
        replies: [{ kind: 'text', body: `Perfecto. Envía aquí la captura de tu Yape, Plin o transferencia y recepción confirma tu cita del ${when}.` }],
        state: { step: 'menu' },
        handoff: true,
      };
    }
    if (!appt.paidAt) {
      await this.appointments.cancel(id, {}, undefined, 'WHATSAPP');
      return this.withMenu(conv, `Listo, cancelamos tu cita del ${when}. Cuando quieras otra, elige *Pedir una cita*.`);
    }
    await this.appointments.requestChange(id);
    return {
      replies: [{ kind: 'text', body: `Entendido. Tu cita del ${when} ya está pagada, así que recepción te escribe por aquí para reprogramarla o coordinar la devolución.` }],
      state: { step: 'menu' },
      handoff: true,
    };
  }


  private repeat(state: BotState, body: string): BotResult {
    return { replies: [{ kind: 'text', body: `${body} (o escribe *menú*)` }], state };
  }

  /** Acepta el id interactivo o el número de la opción escrito a mano. */
  private resolveChoice(msg: Inbound, state: BotState) {
    if (msg.choice) return msg.choice;
    const n = Number(msg.text.trim());
    if (Number.isInteger(n) && n >= 1 && state.options && n <= state.options.length) return state.options[n - 1];
    return undefined;
  }
}
