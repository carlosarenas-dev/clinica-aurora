import { Component, HostListener, input, output } from '@angular/core';
import { Icon } from './icon';

/** Ventana modal centrada (en móvil ocupa la pantalla). Contenido con <ng-content>, pie con [modal-foot]. */
@Component({
  selector: 'app-modal',
  imports: [Icon],
  template: `
    <div class="ov" (click)="closed.emit()">
      <section class="box" [class]="size()" role="dialog" aria-modal="true" [attr.aria-label]="title()" (click)="$event.stopPropagation()">
        <header>
          <div>
            <h2>{{ title() }}</h2>
            @if (subtitle()) { <p>{{ subtitle() }}</p> }
          </div>
          <button class="x" type="button" (click)="closed.emit()" aria-label="Cerrar"><app-icon name="x" [size]="18" /></button>
        </header>
        <div class="body"><ng-content /></div>
        <footer><ng-content select="[modal-foot]" /></footer>
      </section>
    </div>
  `,
  styles: `
    .ov { position: fixed; inset: 0; z-index: 90; background: color-mix(in srgb, var(--ink-deep) 45%, transparent); display: grid; place-items: center; padding: 1.5rem; animation: fade 0.15s; overflow-y: auto; }
    .box { background: var(--white); border-radius: var(--r-lg); width: min(560px, 100%); max-height: calc(100dvh - 3rem); display: flex; flex-direction: column; box-shadow: 0 30px 70px -25px rgb(25 33 79 / 0.55); animation: pop 0.2s ease-out; }
    .box.lg { width: min(980px, 100%); }
    .box.md { width: min(720px, 100%); }
    header { display: flex; justify-content: space-between; align-items: flex-start; gap: 1rem; padding: 1.25rem 1.5rem 1rem; border-bottom: 1px solid var(--line); }
    h2 { font-size: 1.35rem; } header p { color: var(--slate); font-size: 0.9rem; margin-top: 0.2rem; }
    .x { display: grid; place-items: center; }
    .body { padding: 1.25rem 1.5rem; overflow-y: auto; flex: 1; }
    footer { padding: 0.9rem 1.5rem; border-top: 1px solid var(--line); display: flex; justify-content: flex-end; gap: 0.5rem; flex-wrap: wrap; }
    footer:empty { display: none; }
    @media (max-width: 640px) { .ov { padding: 0; place-items: stretch; } .box, .box.lg, .box.md { width: 100%; max-height: 100dvh; border-radius: 0; } }
    @keyframes fade { from { opacity: 0; } } @keyframes pop { from { opacity: 0; transform: translateY(10px) scale(0.98); } }
  `,
})
export class Modal {
  readonly title = input.required<string>();
  readonly subtitle = input<string>();
  readonly size = input<'sm' | 'md' | 'lg'>('sm');
  readonly closed = output<void>();
  @HostListener('document:keydown.escape') esc() { this.closed.emit(); }
}
