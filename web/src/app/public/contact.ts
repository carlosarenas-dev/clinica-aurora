import { Component, effect, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api } from '../core/api';
import { errorMessage } from '../core/format';

type Topic = 'cita' | 'consulta' | 'presupuesto' | 'reclamo' | 'otro';

/** Formulario de contacto: llega a la bandeja de recepción en el panel. */
@Component({
  selector: 'app-contact',
  imports: [FormsModule],
  template: `
    @if (sent()) {
      <div class="sent" role="status">
        <h3>Gracias, {{ firstName() }}.</h3>
        <p>Tu mensaje ya está en recepción. Respondemos el mismo día si escribes en horario de atención; si no, a primera hora del siguiente.</p>
        <button class="link" type="button" (click)="reset()">Enviar otro mensaje</button>
      </div>
    } @else {
      <form (ngSubmit)="send()" #f="ngForm">
        <fieldset class="topics">
          <legend>¿Sobre qué nos escribes?</legend>
          @for (t of topics; track t.id) {
            <label [class.sel]="topic() === t.id">
              <input type="radio" name="topic" [value]="t.id" [ngModel]="topic()" (ngModelChange)="topic.set($event)" />
              {{ t.label }}
            </label>
          }
        </fieldset>
        @if (topic() === 'reclamo') {
          <p class="note">Esto queda registrado en nuestro Libro de Reclamaciones virtual. Te respondemos por escrito en un plazo máximo de 15 días hábiles.</p>
        }
        <label class="field"><span>Nombre y apellido</span><input name="name" [(ngModel)]="form.name" required minlength="2" autocomplete="name" /></label>
        <div class="row">
          <label class="field"><span>Celular</span><input name="phone" [(ngModel)]="form.phone" inputmode="tel" autocomplete="tel" placeholder="9__ ___ ___" /></label>
          <label class="field"><span>Correo</span><input name="email" type="email" [(ngModel)]="form.email" autocomplete="email" /></label>
        </div>
        <label class="field"><span>Mensaje</span><textarea name="body" [(ngModel)]="form.body" required minlength="5" rows="4" [placeholder]="placeholder()"></textarea></label>
        @if (error()) {
          <p class="error-text">{{ error() }}</p>
        }
        <div class="send">
          <button class="btn" type="submit" [disabled]="f.invalid || sending() || (!form.phone && !form.email)">{{ sending() ? 'Enviando…' : 'Enviar mensaje' }}</button>
          <small>Necesitamos un celular o un correo para responderte.</small>
        </div>
      </form>
    }
  `,
  styles: `
    :host { display: block; }
    form { display: grid; gap: 1rem; }
    .topics { border: 0; padding: 0; margin: 0; display: flex; flex-wrap: wrap; gap: 0.4rem; }
    legend { font: 600 0.95rem var(--display); color: var(--ink); margin-bottom: 0.6rem; padding: 0; }
    .topics label { border: 1.5px solid var(--line); border-radius: var(--r-pill); padding: 0.4rem 0.9rem; font-size: 0.9rem; cursor: pointer; background: var(--white); color: var(--slate); }
    .topics label.sel { border-color: var(--ink); background: var(--ink); color: var(--white); }
    .topics label { position: relative; }
    .topics input { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; pointer-events: none; }
    .topics label:has(input:focus-visible) { outline: 3px solid color-mix(in srgb, var(--gum) 60%, transparent); outline-offset: 2px; }
    .note { font-size: 0.88rem; color: var(--ink); background: var(--gum-soft); border-left: 3px solid var(--gum); padding: 0.6rem 0.8rem; }
    .row { display: grid; grid-template-columns: 1fr 1fr; gap: 0.8rem; }
    @media (max-width: 520px) { .row { grid-template-columns: 1fr; } }
    .send { display: flex; align-items: center; gap: 1rem; flex-wrap: wrap; }
    .send small { color: var(--slate); font-size: 0.82rem; }
    .sent { padding: 2rem 0; }
    .sent h3 { font-size: 1.6rem; }
    .sent p { color: var(--slate); margin: 0.6rem 0 1rem; max-width: 42ch; }
    .link { all: unset; cursor: pointer; color: var(--ink); text-decoration: underline; font-weight: 500; }
  `,
})
export class Contact {
  private readonly api = inject(Api);
  /** Permite abrir el formulario con un motivo ya elegido (p. ej. desde "Libro de reclamaciones"). */
  readonly preset = input<Topic | null>(null);

  readonly topics: { id: Topic; label: string }[] = [
    { id: 'cita', label: 'Quiero una cita' },
    { id: 'consulta', label: 'Una consulta' },
    { id: 'presupuesto', label: 'Un presupuesto' },
    { id: 'reclamo', label: 'Un reclamo' },
    { id: 'otro', label: 'Otra cosa' },
  ];
  readonly topic = signal<Topic>('cita');
  readonly sending = signal(false);
  readonly sent = signal(false);
  readonly error = signal('');
  readonly firstName = signal('');
  form = { name: '', phone: '', email: '', body: '' };

  constructor() {
    effect(() => { const p = this.preset(); if (p) this.setTopic(p); });
  }

  setTopic(t: Topic) {
    this.topic.set(t);
    this.sent.set(false);
  }

  placeholder() {
    switch (this.topic()) {
      case 'cita': return 'Cuéntanos qué necesitas y qué días u horas te acomodan. Te llamamos para ofrecerte horarios.';
      case 'presupuesto': return 'Cuéntanos qué tratamiento te interesa. Si ya tienes una evaluación de otro consultorio, menciónalo.';
      case 'reclamo': return 'Describe qué pasó, cuándo y con quién. Mientras más detalle, mejor podremos revisarlo.';
      default: return 'Escríbenos lo que necesites.';
    }
  }

  async send() {
    this.error.set('');
    this.sending.set(true);
    try {
      await this.api.post('public/contact', {
        name: this.form.name, topic: this.topic(), body: this.form.body,
        phone: this.form.phone || undefined, email: this.form.email || undefined,
      });
      this.firstName.set(this.form.name.trim().split(/\s+/)[0]);
      this.sent.set(true);
    } catch (e) {
      this.error.set(errorMessage(e));
    } finally {
      this.sending.set(false);
    }
  }

  reset() {
    this.form = { name: '', phone: '', email: '', body: '' };
    this.sent.set(false);
  }
}
