import { Component, computed, ElementRef, inject, OnDestroy, OnInit, signal, viewChild } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Api, type ChatMessage, type Conversation } from '../core/api';
import { errorMessage } from '../core/format';

type Filter = 'OPEN' | 'BOT' | 'CLOSED' | '';
interface Thread { conversation: Conversation; messages: ChatMessage[]; windowOpen: boolean }

@Component({
  selector: 'app-chat',
  imports: [FormsModule, DatePipe, RouterLink],
  template: `
    <div class="wrap">
      <section class="list">
        <header>
          <h1>WhatsApp</h1>
          @if (simulated()) { <span class="status warn" title="Sin credenciales de Meta: los mensajes no salen del sistema">Modo prueba</span> }
        </header>
        <div class="filters" role="tablist">
          @for (f of filters; track f.id) {
            <button type="button" role="tab" [class.on]="filter() === f.id" (click)="setFilter(f.id)">{{ f.label }}</button>
          }
        </div>
        <ul>
          @for (c of conversations(); track c.id) {
            <li>
              <button type="button" [class.on]="c.id === selectedId()" (click)="open(c.id)">
                <span class="top"><b>{{ display(c) }}</b><time>{{ c.lastMessageAt | date: 'HH:mm' : '-0500' }}</time></span>
                <span class="last">@if (c.messages[0]?.direction === 'OUT') {Tú: }{{ c.messages[0]?.body }}</span>
                <span class="tags">
                  @if (c.status === 'OPEN') { <span class="status gum">Con una persona</span> }
                  @if (c.status === 'BOT') { <span class="status">Asistente</span> }
                  @if (c.unread) { <span class="badge">{{ c.unread }}</span> }
                </span>
              </button>
            </li>
          } @empty { <li class="empty">{{ filter() === 'OPEN' ? 'Ningún chat está derivado a una persona. El asistente atiende el resto.' : 'Sin conversaciones.' }}</li> }
        </ul>
        @if (simulated()) {
          <form class="sim" (ngSubmit)="simulate()">
            <strong>Probar como paciente</strong>
            <input name="sp" [(ngModel)]="simPhone" placeholder="Celular" aria-label="Celular del paciente de prueba" />
            <div class="row">
              <input name="st" [(ngModel)]="simText" placeholder="Escribe como si fueras el paciente" aria-label="Mensaje del paciente" />
              <button class="btn sm" type="submit" [disabled]="!simText">Enviar</button>
            </div>
          </form>
        }
      </section>

      <section class="thread">
        @if (thread(); as t) {
          <header>
            <div>
              <h2>{{ display(t.conversation) }}</h2>
              <span class="muted">+{{ t.conversation.phone }}
                @if (t.conversation.patient; as p) { <a [routerLink]="['/panel/pacientes', p.id]">ver ficha</a> }
              </span>
            </div>
            <div class="actions">
              @if (t.conversation.status !== 'BOT') { <button class="btn ghost sm" type="button" (click)="setStatus('BOT')">Devolver al asistente</button> }
              @if (t.conversation.status === 'BOT') { <button class="btn ghost sm" type="button" (click)="setStatus('OPEN')">Atender yo</button> }
              @if (t.conversation.status !== 'CLOSED') { <button class="btn ghost sm" type="button" (click)="setStatus('CLOSED')">Cerrar conversación</button> }
            </div>
          </header>
          <div class="messages" #scroller>
            @for (m of t.messages; track m.id) {
              <div class="msg" [class.out]="m.direction === 'OUT'" [class.failed]="m.status === 'failed'">
                <p>{{ m.body }}</p>
                <small>
                  @if (m.direction === 'OUT') { {{ m.sentBy ? m.sentBy.firstName : 'Asistente' }}, }
                  {{ m.createdAt | date: 'd MMM HH:mm' : '-0500' }}
                  @if (m.status === 'failed') { <span class="error-text">no enviado: {{ m.error }}</span> }
                </small>
              </div>
            }
          </div>
          @if (t.windowOpen) {
            <form class="composer" (ngSubmit)="send()">
              <textarea name="reply" [(ngModel)]="reply" rows="2" placeholder="Escribe tu respuesta. Al enviarla, el asistente deja de responder en este chat." (keydown.enter)="enter($event)"></textarea>
              <button class="btn" type="submit" [disabled]="!reply.trim() || sending()">Enviar</button>
            </form>
          } @else {
            <p class="closed muted">Pasaron más de 24 horas desde el último mensaje del paciente. WhatsApp solo permite escribirle con una plantilla aprobada; espera a que vuelva a escribir.</p>
          }
          @if (error()) { <p class="error-text pad">{{ error() }}</p> }
        } @else {
          <p class="empty">Elige una conversación.</p>
        }
      </section>
    </div>
  `,
  styles: `
    :host { display: block; height: 100dvh; }
    .wrap { display: grid; grid-template-columns: 340px 1fr; height: 100%; }
    @media (max-width: 900px) { .wrap { grid-template-columns: 1fr; grid-template-rows: 45dvh 1fr; } }
    .list { border-right: 1px solid var(--line); background: var(--white); display: flex; flex-direction: column; min-height: 0; }
    .list header { display: flex; align-items: center; justify-content: space-between; padding: 1.25rem 1rem 0.5rem; }
    h1 { font-size: 1.5rem; }
    .filters { display: flex; gap: 0.25rem; padding: 0 0.75rem 0.5rem; flex-wrap: wrap; }
    .filters button { border: 0; background: none; padding: 0.35rem 0.6rem; border-radius: var(--r-pill); font: 500 0.85rem var(--body); color: var(--slate); cursor: pointer; }
    .filters button.on { background: var(--ink); color: white; }
    ul { list-style: none; margin: 0; padding: 0; overflow-y: auto; flex: 1; }
    li > button { all: unset; box-sizing: border-box; width: 100%; padding: 0.75rem 1rem; display: grid; gap: 0.2rem; cursor: pointer; border-bottom: 1px solid var(--line); }
    li > button:hover { background: var(--porcelain); }
    li > button.on { background: color-mix(in srgb, var(--ink) 7%, white); box-shadow: inset 3px 0 0 var(--ink); }
    .top { display: flex; justify-content: space-between; gap: 0.5rem; }
    time { color: var(--slate); font-size: 0.8rem; }
    .last { color: var(--slate); font-size: 0.88rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .tags { display: flex; gap: 0.35rem; align-items: center; }
    .badge { background: var(--gum); color: white; font-size: 0.75rem; font-weight: 600; border-radius: var(--r-pill); padding: 0.05rem 0.5rem; margin-left: auto; }
    .sim { border-top: 1px solid var(--line); padding: 0.75rem 1rem; display: grid; gap: 0.4rem; background: var(--warn-soft); font-size: 0.88rem; }
    .sim .row { display: flex; gap: 0.4rem; }
    .thread { display: flex; flex-direction: column; min-height: 0; background: var(--porcelain); }
    .thread header { display: flex; justify-content: space-between; align-items: center; gap: 1rem; flex-wrap: wrap; padding: 1rem 1.25rem; background: var(--white); border-bottom: 1px solid var(--line); }
    .thread h2 { font-size: 1.2rem; }
    .actions { display: flex; gap: 0.4rem; flex-wrap: wrap; }
    .messages { flex: 1; overflow-y: auto; padding: 1.25rem; display: flex; flex-direction: column; gap: 0.5rem; }
    .msg { max-width: min(520px, 80%); background: var(--white); border: 1px solid var(--line); border-radius: 14px 14px 14px 4px; padding: 0.55rem 0.8rem; align-self: flex-start; }
    .msg.out { align-self: flex-end; background: #e3e7fb; border-color: #cfd5f5; border-radius: 14px 14px 4px 14px; }
    .msg.failed { border-color: var(--bad); }
    .msg p { white-space: pre-line; font-size: 0.93rem; }
    .msg small { display: block; color: var(--slate); font-size: 0.72rem; margin-top: 0.2rem; text-align: right; }
    .composer { display: flex; gap: 0.5rem; padding: 0.75rem 1rem; background: var(--white); border-top: 1px solid var(--line); align-items: flex-end; }
    .composer textarea { min-height: 2.8rem; }
    .closed { padding: 1rem 1.25rem; background: var(--white); border-top: 1px solid var(--line); font-size: 0.9rem; }
    .pad { padding: 0 1.25rem 1rem; }
  `,
})
export class ChatPage implements OnInit, OnDestroy {
  private readonly api = inject(Api);
  private readonly scroller = viewChild<ElementRef<HTMLDivElement>>('scroller');
  readonly conversations = signal<Conversation[]>([]);
  readonly thread = signal<Thread | null>(null);
  readonly filter = signal<Filter>('OPEN');
  readonly selectedId = computed(() => this.thread()?.conversation.id ?? null);
  readonly simulated = signal(false);
  readonly sending = signal(false);
  readonly error = signal('');
  readonly filters: { id: Filter; label: string }[] = [
    { id: 'OPEN', label: 'Con una persona' },
    { id: 'BOT', label: 'Con el asistente' },
    { id: 'CLOSED', label: 'Cerradas' },
    { id: '', label: 'Todas' },
  ];
  reply = '';
  simPhone = '51955000222';
  simText = 'Hola';
  private timer?: ReturnType<typeof setInterval>;
  private lastCount = 0;

  async ngOnInit() {
    this.simulated.set((await this.api.get<{ simulated: boolean }>('whatsapp/status')).simulated);
    await this.loadList();
    if (!this.conversations().length) {
      this.filter.set('');
      await this.loadList();
    }
    this.timer = setInterval(() => void this.refresh(), 4000);
  }
  ngOnDestroy() {
    clearInterval(this.timer);
  }

  display(c: Conversation) {
    return c.patient ? `${c.patient.firstName} ${c.patient.lastName}` : (c.name ?? `+${c.phone}`);
  }

  async setFilter(f: Filter) {
    this.filter.set(f);
    await this.loadList();
  }

  async loadList() {
    this.conversations.set(await this.api.get<Conversation[]>('whatsapp/conversations', { status: this.filter() }));
  }

  async open(id: number) {
    this.error.set('');
    const t = await this.api.get<Thread>(`whatsapp/conversations/${id}`);
    this.thread.set(t);
    this.scrollDown(t.messages.length);
  }

  private async refresh() {
    await this.loadList();
    const id = this.selectedId();
    if (id) {
      const t = await this.api.get<Thread>(`whatsapp/conversations/${id}`);
      this.thread.set(t);
      this.scrollDown(t.messages.length);
    }
  }

  private scrollDown(count: number) {
    if (count === this.lastCount) return;
    this.lastCount = count;
    setTimeout(() => { const el = this.scroller()?.nativeElement; if (el) el.scrollTop = el.scrollHeight; });
  }

  enter(e: Event) {
    const k = e as KeyboardEvent;
    if (!k.shiftKey) { k.preventDefault(); void this.send(); }
  }

  async send() {
    const id = this.selectedId();
    if (!id || !this.reply.trim()) return;
    this.sending.set(true);
    try {
      await this.api.post(`whatsapp/conversations/${id}/messages`, { body: this.reply.trim() });
      this.reply = '';
      await this.open(id);
      await this.loadList();
    } catch (e) {
      this.error.set(errorMessage(e));
    } finally {
      this.sending.set(false);
    }
  }

  async setStatus(status: 'BOT' | 'OPEN' | 'CLOSED') {
    const id = this.selectedId()!;
    await this.api.patch(`whatsapp/conversations/${id}`, { status });
    await this.open(id);
    await this.loadList();
  }

  async simulate() {
    try {
      await this.api.post('whatsapp/simulate', { phone: this.simPhone, text: this.simText, name: 'Paciente de prueba' });
      this.simText = '';
      if (this.filter() !== '') await this.setFilter('');
      await this.loadList();
      const c = this.conversations().find((x) => x.phone === this.simPhone.replace(/\D/g, '').replace(/^9/, '519'));
      if (c) await this.open(c.id);
    } catch (e) {
      this.error.set(errorMessage(e));
    }
  }
}
