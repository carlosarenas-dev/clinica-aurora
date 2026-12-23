import { afterNextRender, Component, computed, DestroyRef, ElementRef, inject, input, signal } from '@angular/core';

/** Ancho real del gráfico, para espaciar las etiquetas del eje X sin que se pisen. */
function hostWidth() {
  const w = signal(600);
  const el = inject(ElementRef).nativeElement as HTMLElement;
  const ro = new ResizeObserver((e) => w.set(e[0].contentRect.width));
  afterNextRender(() => ro.observe(el));
  inject(DestroyRef).onDestroy(() => ro.disconnect());
  return w;
}
/** Muestra una etiqueta cada `every`; la última solo si no queda pegada a la anterior. */
function showLabel(i: number, n: number, every: number) {
  if (i % every === 0) return true;
  return i === n - 1 && (n - 1) % every >= every * 0.75;
}

/**
 * Gráficos del panel en HTML/SVG, sin librerías. Siguen las reglas de la guía de visualización:
 * barras finas con punta redondeada y base recta, separación de 2 px, líneas de 2 px, rejilla tenue,
 * leyenda cuando hay 2+ series, texto siempre en tinta (nunca del color de la serie) y tooltip al pasar.
 */

export interface Series { key: string; label: string; color: string }
export interface Point { label: string; sub?: string; values: Record<string, number> }

const fmt = (n: number) => (Math.abs(n) >= 10_000 ? `${(n / 1000).toFixed(n % 1000 ? 1 : 0)}K` : n.toLocaleString('es-PE', { maximumFractionDigits: 0 }));

/** Marca "limpia" para el eje Y: 1, 2, 2.5, 5 × 10^n. */
function niceMax(v: number) {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}

// ───────────────── Columnas (apiladas si hay varias series) ─────────────────
@Component({
  selector: 'app-columns',
  template: `
    @if (series().length > 1) {
      <ul class="legend">
        @for (s of series(); track s.key) { <li><i [style.background]="s.color"></i>{{ s.label }}</li> }
      </ul>
    }
    <div class="plot" [style.height.px]="height()" (mouseleave)="hover.set(-1)">
      <div class="grid">
        @for (t of ticks(); track t) { <div class="tick" [style.bottom.%]="(t / max()) * 100"><span>{{ money() ? 'S/ ' : '' }}{{ fmt(t) }}</span></div> }
      </div>
      <div class="cols">
        @for (p of data(); track $index; let i = $index) {
          <button type="button" class="col" [class.on]="hover() === i" (mouseenter)="hover.set(i)" (focus)="hover.set(i)" (blur)="hover.set(-1)" [attr.aria-label]="aria(p)">
            <span class="stack" [style.height.%]="(sum(p) / max()) * 100">
              @for (s of series(); track s.key) {
                @if (p.values[s.key]) { <span class="seg" [style.flex-grow]="p.values[s.key]" [style.background]="s.color"></span> }
              }
            </span>
          </button>
        }
      </div>
      @if (hover() >= 0 && data()[hover()]; as p) {
        <div class="tip" [style.left.%]="((hover() + 0.5) / data().length) * 100" [class.flip]="hover() > data().length * 0.66">
          <strong>{{ money() ? 'S/ ' : '' }}{{ sum(p).toLocaleString('es-PE') }}</strong>
          <span class="tl">{{ p.label }}{{ p.sub ? ' · ' + p.sub : '' }}</span>
          @if (series().length > 1) {
            @for (s of series(); track s.key) {
              @if (p.values[s.key]) { <span class="row"><i [style.background]="s.color"></i><b>{{ p.values[s.key] }}</b> {{ s.label }}</span> }
            }
          }
        </div>
      }
    </div>
    <div class="xaxis">
      @for (p of data(); track $index; let i = $index) {
        <span [style.visibility]="show(i) ? 'visible' : 'hidden'">{{ p.label }}</span>
      }
    </div>
  `,
  styleUrl: './charts.scss',
})
export class Columns {
  readonly data = input.required<Point[]>();
  readonly series = input.required<Series[]>();
  readonly height = input(200);
  readonly money = input(false);
  readonly hover = signal(-1);
  protected readonly fmt = fmt;
  readonly max = computed(() => niceMax(Math.max(0, ...this.data().map((p) => this.sum(p)))));
  readonly ticks = computed(() => [0, 0.5, 1].map((f) => f * this.max()));
  private readonly w = hostWidth();
  readonly every = computed(() => Math.max(1, Math.ceil(this.data().length / Math.max(3, Math.min(10, Math.floor(this.w() / 58))))));
  show(i: number) { return showLabel(i, this.data().length, this.every()); }
  sum(p: Point) { return this.series().reduce((a, s) => a + (p.values[s.key] ?? 0), 0); }
  aria(p: Point) { return `${p.label}: ${this.series().map((s) => `${s.label} ${p.values[s.key] ?? 0}`).join(', ')}`; }
}

// ───────────────── Línea con área (una serie) ─────────────────
@Component({
  selector: 'app-line',
  template: `
    <div class="plot" [style.height.px]="height()" (mousemove)="move($event)" (mouseleave)="hover.set(-1)">
      <div class="grid">
        @for (t of ticks(); track t) { <div class="tick" [style.bottom.%]="(t / max()) * 100"><span>{{ prefix() }}{{ fmt(t) }}</span></div> }
      </div>
      <svg class="line" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <path [attr.d]="area()" [attr.fill]="color()" fill-opacity="0.1" />
        <path [attr.d]="path()" fill="none" [attr.stroke]="color()" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round" />
      </svg>
      @if (data().length) {
        <span class="dot" [style.left.%]="x(data().length - 1)" [style.bottom.%]="y(data().length - 1)" [style.background]="color()"></span>
      }
      @if (hover() >= 0 && data()[hover()]; as p) {
        <div class="cross" [style.left.%]="x(hover())"></div>
        <span class="dot" [style.left.%]="x(hover())" [style.bottom.%]="y(hover())" [style.background]="color()"></span>
        <div class="tip" [style.left.%]="x(hover())" [class.flip]="hover() > data().length * 0.66">
          <strong>{{ prefix() }}{{ p.value.toLocaleString('es-PE') }}</strong>
          <span class="tl">{{ p.label }}</span>
        </div>
      }
    </div>
    <div class="xaxis">
      @for (p of data(); track $index; let i = $index) {
        <span [style.visibility]="show(i) ? 'visible' : 'hidden'">{{ p.label }}</span>
      }
    </div>
  `,
  styleUrl: './charts.scss',
})
export class Line {
  readonly data = input.required<{ label: string; value: number }[]>();
  readonly color = input('#257de0');
  readonly height = input(200);
  readonly prefix = input('');
  readonly hover = signal(-1);
  protected readonly fmt = fmt;
  readonly max = computed(() => niceMax(Math.max(0, ...this.data().map((p) => p.value))));
  readonly ticks = computed(() => [0, 0.5, 1].map((f) => f * this.max()));
  private readonly w = hostWidth();
  readonly every = computed(() => Math.max(1, Math.ceil(this.data().length / Math.max(3, Math.min(8, Math.floor(this.w() / 64))))));
  show(i: number) { return showLabel(i, this.data().length, this.every()); }
  x(i: number) { const n = this.data().length; return n <= 1 ? 50 : (i / (n - 1)) * 100; }
  y(i: number) { return (this.data()[i].value / this.max()) * 100; }
  readonly path = computed(() => this.data().map((_, i) => `${i ? 'L' : 'M'}${this.x(i)},${100 - this.y(i)}`).join(''));
  readonly area = computed(() => (this.data().length ? `${this.path()}L100,100L0,100Z` : ''));
  move(e: MouseEvent) {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const n = this.data().length;
    if (!n) return;
    this.hover.set(Math.max(0, Math.min(n - 1, Math.round(((e.clientX - r.left) / r.width) * (n - 1)))));
  }
}

// ───────────────── Barras horizontales (ranking) ─────────────────
@Component({
  selector: 'app-bars',
  template: `
    <ul class="bars">
      @for (r of rows(); track r.label) {
        <li [title]="r.label + ': ' + (money() ? 'S/ ' : '') + r.value.toLocaleString('es-PE') + (r.hint ? ' · ' + r.hint : '')">
          <span class="bl"><i [style.background]="r.color ?? color()"></i>{{ r.label }}</span>
          <span class="track"><span class="fill" [style.width.%]="max() ? (r.value / max()) * 100 : 0" [style.background]="r.color ?? color()"></span></span>
          <span class="bv">{{ money() ? 'S/ ' : '' }}{{ r.value.toLocaleString('es-PE', { maximumFractionDigits: 0 }) }}</span>
        </li>
      } @empty {
        <li class="none">Sin datos en este período.</li>
      }
    </ul>
  `,
  styleUrl: './charts.scss',
})
export class Bars {
  readonly rows = input.required<{ label: string; value: number; color?: string; hint?: string }[]>();
  readonly color = input('#257de0');
  readonly money = input(false);
  readonly max = computed(() => Math.max(0, ...this.rows().map((r) => r.value)));
}

// ───────────────── Barra segmentada (un total en partes) ─────────────────
@Component({
  selector: 'app-segbar',
  template: `
    <div class="seg-bar" role="img" [attr.aria-label]="aria()">
      @for (p of parts(); track p.key) {
        @if (p.value) {
          <span class="part" [style.flex-grow]="p.value" [style.background]="p.color" [style.color]="p.ink ?? '#fff'" [title]="p.label + ': ' + p.value + ' (' + pct(p.value) + ')'">
            @if (p.value / total() > 0.08) { {{ pct(p.value) }} }
          </span>
        }
      }
    </div>
    <ul class="legend wide">
      @for (p of parts(); track p.key) {
        <li><i [style.background]="p.color"></i>{{ p.label }} <b>{{ p.value }}</b></li>
      }
    </ul>
  `,
  styleUrl: './charts.scss',
})
export class SegBar {
  readonly parts = input.required<{ key: string; label: string; value: number; color: string; ink?: string }[]>();
  readonly total = computed(() => this.parts().reduce((a, p) => a + p.value, 0) || 1);
  pct(v: number) { return `${Math.round((v / this.total()) * 100)} %`; }
  aria() { return this.parts().map((p) => `${p.label} ${p.value}`).join(', '); }
}

// ───────────────── Mapa de calor día × hora (secuencial, un solo tono) ─────────────────
const RAMP = ['#eef4fd', '#cce3fd', '#9dc8f7', '#6aabf1', '#338ced', '#2370cd', '#1757ac', '#0e3d7e'];
@Component({
  selector: 'app-heat',
  template: `
    <div class="heat" [style.--cols]="hours().length">
      <span></span>
      @for (h of hours(); track h) { <span class="hh">{{ h }}</span> }
      @for (d of days; track d.n) {
        <span class="dd">{{ d.label }}</span>
        @for (h of hours(); track h) {
          @let v = value(d.n, h);
          <span class="cell" [style.background]="v ? ramp(v) : 'var(--porcelain)'" [title]="d.label + ' ' + h + ':00 · ' + v + ' citas'"></span>
        }
      }
    </div>
    <div class="ramp"><span>Menos</span>@for (c of rampColors; track c) { <i [style.background]="c"></i> }<span>Más citas</span></div>
  `,
  styleUrl: './charts.scss',
})
export class Heat {
  readonly cells = input.required<{ weekday: number; hour: number; count: number }[]>();
  readonly days = [1, 2, 3, 4, 5, 6].map((n) => ({ n, label: ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'][n] }));
  readonly rampColors = RAMP.slice(1);
  readonly hours = computed(() => {
    const hs = this.cells().map((c) => c.hour);
    if (!hs.length) return [] as number[];
    return Array.from({ length: Math.max(...hs) - Math.min(...hs) + 1 }, (_, i) => Math.min(...hs) + i);
  });
  private readonly max = computed(() => Math.max(1, ...this.cells().map((c) => c.count)));
  value(d: number, h: number) { return this.cells().find((c) => c.weekday === d && c.hour === h)?.count ?? 0; }
  ramp(v: number) { return RAMP[Math.min(RAMP.length - 1, 1 + Math.floor((v / this.max()) * (RAMP.length - 2)))]; }
}
