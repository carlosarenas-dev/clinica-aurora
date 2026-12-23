import { Component, computed, effect, input, output, signal } from '@angular/core';
import { Icon } from './icon';

export interface DayPlan { duration: number; blocks: { start: string; end: string }[]; busy: { start: string; end: string }[]; free: string[] }

const min = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

/**
 * Selector de hora con forma de reloj. Solo se pueden elegir horas dentro del horario laboral del odontólogo
 * ese día y que no choquen con otra cita (según la duración del tratamiento).
 */
@Component({
  selector: 'app-clock-picker',
  imports: [Icon],
  template: `
    @if (!plan()) {
      <p class="muted">Elige odontólogo y fecha para ver sus horas.</p>
    } @else if (!plan()!.blocks.length) {
      <p class="warn"><app-icon name="alert" [size]="16" /> El odontólogo no atiende este día. Elige otra fecha u otro odontólogo.</p>
    } @else {
      <div class="wrap">
        <div class="face" role="listbox" aria-label="Hora">
          <svg viewBox="0 0 200 200" aria-hidden="true">
            <circle cx="100" cy="100" r="96" class="rim" />
            @if (hand(); as h) {
              <line x1="100" y1="100" [attr.x2]="h.x" [attr.y2]="h.y" class="hand" />
            }
            <circle cx="100" cy="100" r="4" class="pin" />
          </svg>
          @for (h of hours(); track h.hour) {
            <button
              type="button"
              class="h"
              role="option"
              [style.left.%]="h.x"
              [style.top.%]="h.y"
              [class.free]="h.free > 0"
              [class.full]="h.work && !h.free"
              [class.sel]="hour() === h.hour"
              [disabled]="!h.free"
              [attr.aria-selected]="hour() === h.hour"
              [attr.aria-label]="h.hour + ' horas, ' + (h.free ? h.free + ' horarios libres' : h.work ? 'ocupado' : 'fuera de horario')"
              [title]="h.work ? (h.free ? h.free + ' horarios libres' : 'Todo ocupado') : 'Fuera del horario'"
              (click)="hour.set(h.hour)"
            >{{ h.hour }}</button>
          }
          <div class="center">
            <strong>{{ value() || '--:--' }}</strong>
            <small>{{ plan()!.duration }} min</small>
          </div>
        </div>

        <div class="side">
          <p class="lbl"><app-icon name="clock" [size]="14" /> Horario del día</p>
          <div class="day">
            @for (b of plan()!.blocks; track b.start) { <span class="blk" [style.left.%]="pos(b.start)" [style.width.%]="pos(b.end) - pos(b.start)"></span> }
            @for (b of plan()!.busy; track $index) { <span class="busy" [style.left.%]="pos(b.start)" [style.width.%]="pos(b.end) - pos(b.start)"></span> }
            @if (value()) { <span class="mark" [style.left.%]="pos(value())" [style.width.%]="(plan()!.duration / span()) * 100"></span> }
          </div>
          <p class="ranges">{{ ranges() }}</p>
          <ul class="key"><li><i class="k-free"></i>Libre</li><li><i class="k-busy"></i>Ocupado</li><li><i class="k-sel"></i>Tu cita</li></ul>

          @if (hour() !== null) {
            <p class="lbl">Minutos libres a las {{ hour() }}</p>
            <div class="mins">
              @for (t of minutes(); track t) {
                <button type="button" [class.sel]="t === value()" (click)="valueChange.emit(t)">{{ t }}</button>
              } @empty {
                <span class="muted">Sin horarios libres en esa hora.</span>
              }
            </div>
          } @else {
            <p class="muted hint">Toca una hora del reloj. Las grises están fuera del horario o llenas.</p>
          }
        </div>
      </div>
    }
  `,
  styles: `
    :host { display: block; }
    .warn { display: flex; gap: 0.45rem; align-items: center; color: var(--warn); background: var(--warn-soft); padding: 0.6rem 0.8rem; border-radius: var(--r-sm); font-size: 0.9rem; }
    .wrap { display: grid; grid-template-columns: 220px 1fr; gap: 1.25rem; align-items: start; }
    @media (max-width: 560px) { .wrap { grid-template-columns: 1fr; justify-items: center; } .side { width: 100%; } }
    .face { position: relative; width: 220px; aspect-ratio: 1; }
    svg { position: absolute; inset: 0; width: 100%; height: 100%; }
    .rim { fill: var(--porcelain); stroke: var(--line); stroke-width: 1.5; }
    .hand { stroke: var(--gum); stroke-width: 2.5; stroke-linecap: round; }
    .pin { fill: var(--gum); }
    .h {
      position: absolute; transform: translate(-50%, -50%); width: 2.15rem; height: 2.15rem; border-radius: 50%;
      border: 0; background: transparent; color: #b4b8c8; font: 600 0.85rem var(--body); cursor: not-allowed; font-variant-numeric: tabular-nums;
    }
    .h.full { color: var(--slate); text-decoration: line-through; }
    .h.free { background: var(--white); color: var(--ink); cursor: pointer; box-shadow: 0 0 0 1.5px var(--ink) inset; }
    .h.free:hover { background: var(--gum-soft); }
    .h.sel { background: var(--gum); color: var(--white); box-shadow: none; }
    .center { position: absolute; left: 50%; top: 50%; transform: translate(-50%, 30%); text-align: center; display: grid; pointer-events: none; }
    .center strong { font: 700 1.35rem var(--display); color: var(--ink); font-variant-numeric: tabular-nums; }
    .center small { color: var(--slate); font-size: 0.72rem; }
    .lbl { display: flex; align-items: center; gap: 0.35rem; font-size: 0.78rem; font-weight: 600; color: var(--slate); text-transform: uppercase; letter-spacing: 0.06em; margin: 0 0 0.45rem; }
    .day { position: relative; height: 14px; border-radius: 7px; background: repeating-linear-gradient(-45deg, #eef0f5 0 4px, #e3e6ee 4px 8px); overflow: hidden; }
    .blk { position: absolute; top: 0; bottom: 0; background: #cfe8da; }
    .busy { position: absolute; top: 0; bottom: 0; background: #9aa1bd; border-left: 1px solid var(--white); }
    .mark { position: absolute; top: 0; bottom: 0; background: var(--gum); min-width: 3px; }
    .ranges { font-size: 0.82rem; color: var(--text); margin: 0.35rem 0 0.3rem; font-variant-numeric: tabular-nums; }
    .key { list-style: none; margin: 0 0 1rem; padding: 0; display: flex; gap: 0.9rem; font-size: 0.75rem; color: var(--slate); }
    .key li { display: flex; align-items: center; gap: 0.3rem; } .key i { width: 12px; height: 8px; border-radius: 2px; }
    .k-free { background: #cfe8da; } .k-busy { background: #9aa1bd; } .k-sel { background: var(--gum); }
    .mins { display: flex; flex-wrap: wrap; gap: 0.35rem; }
    .mins button { border: 1.5px solid var(--line); background: var(--white); border-radius: var(--r-pill); padding: 0.35rem 0.8rem; font: 600 0.88rem var(--body); color: var(--ink); cursor: pointer; font-variant-numeric: tabular-nums; }
    .mins button:hover { border-color: var(--ink); }
    .mins button.sel { background: var(--ink); border-color: var(--ink); color: var(--white); }
    .hint { font-size: 0.85rem; }
  `,
})
export class ClockPicker {
  readonly plan = input<DayPlan | null>(null);
  readonly value = input<string>('');
  readonly valueChange = output<string>();
  readonly hour = signal<number | null>(null);

  constructor() {
    // Al recibir un valor (p. ej. al editar una cita) se marca su hora.
    effect(() => { const v = this.value(); if (v) this.hour.set(Number(v.slice(0, 2))); });
  }

  /** Doce posiciones del reloj; cada hora de 8 a 19 cae en la suya (8→VIII … 19→VII). */
  readonly hours = computed(() => {
    const p = this.plan();
    return Array.from({ length: 12 }, (_, i) => 8 + i).map((hour) => {
      const a = ((hour % 12) / 12) * Math.PI * 2 - Math.PI / 2;
      const work = !!p?.blocks.some((b) => min(b.start) < (hour + 1) * 60 && min(b.end) > hour * 60);
      const free = p?.free.filter((t) => Number(t.slice(0, 2)) === hour).length ?? 0;
      return { hour, x: 50 + 40 * Math.cos(a), y: 50 + 40 * Math.sin(a), work, free };
    });
  });
  readonly minutes = computed(() => (this.plan()?.free ?? []).filter((t) => Number(t.slice(0, 2)) === this.hour()));
  readonly hand = computed(() => {
    const h = this.hour();
    if (h === null) return null;
    const a = ((h % 12) / 12) * Math.PI * 2 - Math.PI / 2;
    return { x: 100 + 58 * Math.cos(a), y: 100 + 58 * Math.sin(a) };
  });

  // Barra del día: de la primera a la última hora laboral.
  private readonly from = computed(() => Math.min(...(this.plan()?.blocks ?? [{ start: '08:00' }]).map((b) => min(b.start))));
  private readonly to = computed(() => Math.max(...(this.plan()?.blocks ?? [{ end: '20:00' }]).map((b) => min(b.end))));
  readonly span = computed(() => Math.max(60, this.to() - this.from()));
  pos(t: string) { return Math.max(0, Math.min(100, ((min(t) - this.from()) / this.span()) * 100)); }
  readonly ranges = computed(() => (this.plan()?.blocks ?? []).map((b) => `${b.start} – ${b.end}`).join('  ·  '));
}
