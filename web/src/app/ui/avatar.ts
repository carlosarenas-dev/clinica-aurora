import { Component, computed, effect, inject, Injectable, input, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Api } from '../core/api';

/** Caché de fotos de pacientes (se piden con la sesión, como blob). */
@Injectable({ providedIn: 'root' })
export class PhotoCache {
  private readonly api = inject(Api);
  private readonly urls = new Map<string, Promise<string | null>>();

  get(id: number, version = '') {
    const k = `${id}:${version}`;
    if (!this.urls.has(k)) {
      this.urls.set(k, firstValueFrom(this.api.blob(`patients/${id}/photo`)).then((b) => URL.createObjectURL(b)).catch(() => null));
    }
    return this.urls.get(k)!;
  }
  /** Tras cambiar o quitar la foto. */
  forget(id: number) {
    for (const k of [...this.urls.keys()]) if (k.startsWith(`${id}:`)) {
      void this.urls.get(k)!.then((u) => u && URL.revokeObjectURL(u));
      this.urls.delete(k);
    }
  }
}

const TONES = ['#26306b', '#a33f63', '#1f6f5c', '#6a4ce2', '#9a5a12', '#1b64be'];

/** Foto del paciente o, si no tiene, sus iniciales sobre un color estable. */
@Component({
  selector: 'app-avatar',
  template: `
    @if (url(); as u) {
      <img [src]="u" [alt]="first() + ' ' + last()" />
    } @else {
      <span [style.background]="tone()">{{ ini() }}</span>
    }
  `,
  styles: `
    :host { display: inline-grid; flex-shrink: 0; width: var(--s); height: var(--s); border-radius: var(--radius, 50%); overflow: hidden; background: var(--porcelain); }
    img { width: 100%; height: 100%; object-fit: cover; display: block; }
    span { display: grid; place-items: center; color: #fff; font: 600 calc(var(--s) * 0.36) var(--display); }
  `,
  host: { '[style.--s]': 'size() + "px"' },
})
export class Avatar {
  private readonly cache = inject(PhotoCache);
  readonly patientId = input<number>();
  readonly photo = input<boolean | string | null | undefined>(false);
  readonly first = input('');
  readonly last = input('');
  readonly size = input(40);
  readonly url = signal<string | null>(null);
  readonly ini = computed(() => `${this.first().trim()[0] ?? ''}${this.last().trim()[0] ?? ''}`.toUpperCase());
  readonly tone = computed(() => TONES[(this.patientId() ?? this.ini().charCodeAt(0) ?? 0) % TONES.length]);

  constructor() {
    effect(() => {
      const id = this.patientId();
      const ph = this.photo();
      this.url.set(null);
      if (id && ph) void this.cache.get(id, typeof ph === 'string' ? ph : '').then((u) => this.url.set(u));
    });
  }
}
