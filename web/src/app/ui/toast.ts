import { Component, inject, Injectable, signal } from '@angular/core';
import { Icon } from './icon';

type Tone = 'ok' | 'bad' | 'info' | 'warn';
interface Toast { id: number; tone: Tone; text: string }
interface Ask { title: string; text: string; confirm: string; danger: boolean; resolve: (v: boolean) => void }

/** Avisos flotantes y diálogos de confirmación del panel. */
@Injectable({ providedIn: 'root' })
export class Notify {
  readonly toasts = signal<Toast[]>([]);
  readonly ask = signal<Ask | null>(null);
  private seq = 0;

  show(text: string, tone: Tone = 'ok', ms = 3500) {
    const id = ++this.seq;
    this.toasts.update((t) => [...t, { id, tone, text }]);
    setTimeout(() => this.dismiss(id), ms);
  }
  ok(text: string) { this.show(text, 'ok'); }
  error(text: string) { this.show(text, 'bad', 6000); }
  dismiss(id: number) { this.toasts.update((t) => t.filter((x) => x.id !== id)); }

  /** Confirmación modal: devuelve true si el usuario acepta. */
  confirm(title: string, text: string, confirm = 'Confirmar', danger = false) {
    return new Promise<boolean>((resolve) => this.ask.set({ title, text, confirm, danger, resolve }));
  }
  answer(v: boolean) {
    this.ask()?.resolve(v);
    this.ask.set(null);
  }
}

const ICON: Record<Tone, string> = { ok: 'ok', bad: 'x-circle', info: 'info', warn: 'alert' };

@Component({
  selector: 'app-notify-host',
  imports: [Icon],
  template: `
    <div class="stack" aria-live="polite">
      @for (t of n.toasts(); track t.id) {
        <div class="t" [class]="t.tone" role="status">
          <app-icon [name]="icon[t.tone]" [size]="18" />
          <span>{{ t.text }}</span>
          <button type="button" (click)="n.dismiss(t.id)" aria-label="Cerrar aviso"><app-icon name="x" [size]="14" /></button>
        </div>
      }
    </div>
    @if (n.ask(); as a) {
      <div class="ov" (click)="n.answer(false)">
        <div class="dlg" role="alertdialog" aria-modal="true" [attr.aria-label]="a.title" (click)="$event.stopPropagation()">
          <div class="ic" [class.danger]="a.danger"><app-icon [name]="a.danger ? 'alert' : 'info'" [size]="22" /></div>
          <h2>{{ a.title }}</h2>
          <p>{{ a.text }}</p>
          <footer>
            <button class="btn ghost" type="button" (click)="n.answer(false)">Volver</button>
            <button class="btn" [class.danger-solid]="a.danger" type="button" (click)="n.answer(true)">{{ a.confirm }}</button>
          </footer>
        </div>
      </div>
    }
  `,
  styles: `
    .stack { position: fixed; right: 1.25rem; bottom: 1.25rem; z-index: 120; display: grid; gap: 0.5rem; width: min(380px, calc(100vw - 2.5rem)); }
    .t { display: flex; align-items: center; gap: 0.6rem; padding: 0.75rem 0.85rem; border-radius: var(--r-md); background: var(--white); border: 1px solid var(--line); box-shadow: 0 12px 30px -12px rgb(25 33 79 / 0.35); font-size: 0.92rem; animation: in 0.25s ease-out; border-left: 4px solid var(--ink); }
    .t.ok { border-left-color: var(--ok); } .t.ok app-icon { color: var(--ok); }
    .t.bad { border-left-color: var(--bad); } .t.bad app-icon { color: var(--bad); }
    .t.warn { border-left-color: var(--warn); } .t.warn app-icon { color: var(--warn); }
    .t span { flex: 1; }
    .t button { all: unset; cursor: pointer; color: var(--slate); display: grid; place-items: center; width: 1.5rem; height: 1.5rem; border-radius: 50%; }
    .t button:hover { background: var(--porcelain); }
    @keyframes in { from { opacity: 0; transform: translateY(8px); } }
    .ov { position: fixed; inset: 0; z-index: 130; background: color-mix(in srgb, var(--ink-deep) 45%, transparent); display: grid; place-items: center; padding: 1rem; animation: fade 0.15s; }
    .dlg { background: var(--white); border-radius: var(--r-lg); padding: 1.5rem; width: min(420px, 100%); display: grid; gap: 0.6rem; box-shadow: 0 30px 60px -20px rgb(25 33 79 / 0.5); animation: pop 0.18s ease-out; }
    .ic { width: 2.75rem; height: 2.75rem; border-radius: 50%; display: grid; place-items: center; background: var(--porcelain); color: var(--ink); }
    .ic.danger { background: var(--bad-soft); color: var(--bad); }
    h2 { font-size: 1.25rem; } p { color: var(--slate); }
    footer { display: flex; justify-content: flex-end; gap: 0.5rem; margin-top: 0.75rem; }
    .danger-solid { background: var(--bad); } .danger-solid:hover { background: color-mix(in srgb, var(--bad) 85%, black); }
    @keyframes fade { from { opacity: 0; } } @keyframes pop { from { opacity: 0; transform: scale(0.96); } }
  `,
})
export class NotifyHost {
  protected readonly n = inject(Notify);
  protected readonly icon = ICON;
}
