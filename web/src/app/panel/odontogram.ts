import { Component, computed, input, output, signal } from '@angular/core';
import type { ToothRecord } from '../core/api';

export const CONDITIONS = [
  { id: 'caries', label: 'Caries', color: '#d0362f', scope: 'surface' },
  { id: 'obturado', label: 'Obturado', color: '#2f5fd0', scope: 'surface' },
  { id: 'corona', label: 'Corona', color: '#2f5fd0', scope: 'tooth' },
  { id: 'endodoncia', label: 'Endodoncia', color: '#2f5fd0', scope: 'tooth' },
  { id: 'extraccion', label: 'Extracción indicada', color: '#d0362f', scope: 'tooth' },
  { id: 'ausente', label: 'Ausente', color: '#2f5fd0', scope: 'tooth' },
  { id: 'sano', label: 'Borrar', color: '#ffffff', scope: 'any' },
] as const;

const UPPER = [18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28];
const LOWER = [48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38];

/** Odontograma FDI (adulto) con 5 caras por pieza. */
@Component({
  selector: 'app-odontogram',
  template: `
    <div class="tools" role="radiogroup" aria-label="Condición">
      @for (c of conditions; track c.id) {
        <button type="button" role="radio" [attr.aria-checked]="tool() === c.id" [class.on]="tool() === c.id" (click)="tool.set(c.id)">
          <i [style.background]="c.color"></i>{{ c.label }}
        </button>
      }
    </div>
    <p class="muted help">Elige una condición y toca la cara de la pieza (caries, obturado) o el número de la pieza (corona, endodoncia, extracción, ausente).</p>
    <div class="chart">
      @for (row of rows; track $index) {
        <div class="row" [class.lower]="$index === 1">
          @for (t of row; track t) {
            <div class="tooth">
              <button type="button" class="num" (click)="clickTooth(t)" [attr.aria-label]="'Pieza ' + t">{{ t }}</button>
              <svg viewBox="0 0 40 40" [attr.aria-label]="'Caras de la pieza ' + t">
                @for (f of faces(t); track f.s) {
                  <polygon [attr.points]="f.points" [attr.fill]="fill(t, f.s)" (click)="clickSurface(t, f.s)"><title>{{ t }} {{ f.s }}</title></polygon>
                }
                @switch (whole(t)) {
                  @case ('corona') { <circle cx="20" cy="20" r="18" fill="none" stroke="#2f5fd0" stroke-width="2.5" /> }
                  @case ('endodoncia') { <line x1="20" y1="2" x2="20" y2="38" stroke="#2f5fd0" stroke-width="3" /> }
                  @case ('ausente') { <path d="M4 4 36 36M36 4 4 36" stroke="#2f5fd0" stroke-width="3" /> }
                  @case ('extraccion') { <path d="M4 4 36 36M36 4 4 36" stroke="#d0362f" stroke-width="3" /> }
                }
              </svg>
            </div>
          }
        </div>
      }
    </div>
  `,
  styles: `
    .tools { display: flex; flex-wrap: wrap; gap: 0.35rem; }
    .tools button { display: flex; align-items: center; gap: 0.4rem; border: 1.5px solid var(--line); background: var(--white); border-radius: var(--r-pill); padding: 0.35rem 0.75rem; font: 500 0.85rem var(--body); cursor: pointer; color: var(--text); }
    .tools button.on { border-color: var(--ink); background: var(--porcelain); font-weight: 600; }
    .tools i { width: 0.75rem; height: 0.75rem; border-radius: 3px; border: 1px solid #9aa0b8; }
    .help { font-size: 0.85rem; margin: 0.6rem 0 1rem; }
    .chart { overflow-x: auto; display: grid; gap: 1.25rem; padding-bottom: 0.5rem; }
    .row { display: flex; gap: 4px; }
    .row > .tooth:nth-child(8) { margin-right: 14px; }
    .tooth { display: grid; justify-items: center; gap: 2px; }
    .lower .tooth { grid-template-rows: auto auto; }
    .lower .num { order: 2; }
    .num { border: 0; background: none; font: 600 0.75rem var(--body); color: var(--slate); cursor: pointer; padding: 2px 4px; border-radius: 4px; }
    .num:hover { background: var(--porcelain); color: var(--ink); }
    svg { width: 38px; height: 38px; }
    polygon { stroke: #9aa0b8; stroke-width: 1; cursor: pointer; }
    polygon:hover { stroke: var(--ink); stroke-width: 1.6; }
    svg path, svg line, svg circle { pointer-events: none; }
  `,
})
export class Odontogram {
  readonly records = input.required<ToothRecord[]>();
  readonly change = output<{ tooth: number; surface: string | null; condition: string }>();
  readonly tool = signal<string>('caries');
  readonly conditions = CONDITIONS;
  readonly rows = [UPPER, LOWER];

  private readonly map = computed(() => {
    const m = new Map<string, string>();
    for (const r of this.records()) m.set(`${r.tooth}:${r.surface ?? '*'}`, r.condition);
    return m;
  });

  /** Cara visual → cara anatómica según cuadrante. */
  faces(t: number) {
    const q = Math.floor(t / 10);
    const upper = q === 1 || q === 2;
    const rightSideIsMesial = q === 1 || q === 4;
    return [
      { s: upper ? 'V' : 'L', points: '0,0 40,0 28,12 12,12' },
      { s: upper ? 'L' : 'V', points: '12,28 28,28 40,40 0,40' },
      { s: rightSideIsMesial ? 'D' : 'M', points: '0,0 12,12 12,28 0,40' },
      { s: rightSideIsMesial ? 'M' : 'D', points: '40,0 40,40 28,28 28,12' },
      { s: 'O', points: '12,12 28,12 28,28 12,28' },
    ];
  }

  fill(t: number, s: string) {
    const c = this.map().get(`${t}:${s}`);
    return c === 'caries' ? '#f3b6b1' : c === 'obturado' ? '#b9caf3' : '#ffffff';
  }

  whole(t: number) {
    return this.map().get(`${t}:*`) ?? null;
  }

  clickSurface(tooth: number, surface: string) {
    const c = CONDITIONS.find((x) => x.id === this.tool())!;
    if (c.scope === 'tooth') return this.clickTooth(tooth);
    this.change.emit({ tooth, surface, condition: c.id });
  }

  clickTooth(tooth: number) {
    const c = CONDITIONS.find((x) => x.id === this.tool())!;
    if (c.scope === 'surface') return;
    this.change.emit({ tooth, surface: null, condition: c.id });
  }
}
