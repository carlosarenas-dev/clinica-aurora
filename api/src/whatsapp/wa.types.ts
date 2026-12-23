export interface Option {
  id: string;
  title: string;
  description?: string;
}

/** Mensaje saliente independiente del canal: se envía como interactivo y se guarda como texto numerado. */
export type OutMessage =
  | { kind: 'text'; body: string }
  | { kind: 'buttons'; body: string; options: Option[] } // máx. 3
  | { kind: 'list'; body: string; button: string; options: Option[] } // máx. 10
  | { kind: 'template'; name: string; lang: string; params: string[]; fallback: string };

export interface Inbound {
  waId?: string;
  from: string;
  name?: string;
  text: string;
  /** id de la opción elegida (button_reply / list_reply) */
  choice?: string;
}

export interface BotState {
  step: string;
  options?: string[];
  data?: Record<string, string | number>;
}
