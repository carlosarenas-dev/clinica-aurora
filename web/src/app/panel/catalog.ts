import { Component, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, type Service } from '../core/api';
import { errorMessage, money } from '../core/format';

@Component({
  selector: 'app-catalog',
  imports: [FormsModule],
  template: `
    <div class="page">
      <div class="page-head">
        <div><h1>Servicios y precios</h1><p>Lo que aparece en la web, en el asistente de WhatsApp y en caja</p></div>
        <div class="actions"><button class="btn" type="button" (click)="edit(null)">Agregar servicio</button></div>
      </div>
      <div class="sheet">
        <table class="data stack">
          <thead><tr><th>Código</th><th>Servicio</th><th>Duración</th><th class="num">Precio (con IGV)</th><th>En la web</th></tr></thead>
          <tbody>
            @for (s of list(); track s.id) {
              <tr class="link" [class.off]="!s.active" (click)="edit(s)">
                <td class="muted" data-label="Código">{{ s.code }}</td><td class="head"><b>{{ s.name }}</b></td><td data-label="Duración">{{ s.durationMin }} min</td>
                <td class="num" data-label="Precio">{{ money(s.price) }}</td><td data-label="En la web">{{ s.showOnWeb ? 'Sí' : 'No' }}@if (!s.active) { <span class="status">Inactivo</span>}</td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    </div>
    @if (form(); as f) {
      <div class="drawer-host">
        <div class="backdrop" (click)="form.set(null)"></div>
        <form class="drawer" (ngSubmit)="save()">
          <header><h2>{{ f.id ? f.name : 'Nuevo servicio' }}</h2><button class="x" type="button" (click)="form.set(null)" aria-label="Cerrar">✕</button></header>
          <div class="form-grid">
            <label class="field"><span>Código</span><input name="c" [(ngModel)]="f.code" required /></label>
            <label class="field"><span>Duración (min)</span><input name="d" type="number" min="5" step="5" [(ngModel)]="f.durationMin" /></label>
            <label class="field wide"><span>Nombre</span><input name="n" [(ngModel)]="f.name" required /></label>
            <label class="field wide"><span>Descripción para pacientes</span><textarea name="ds" [(ngModel)]="f.description" rows="2"></textarea></label>
            <label class="field"><span>Precio con IGV (S/)</span><input name="p" type="number" min="0" step="0.5" [(ngModel)]="f.price" /></label>
            <div class="field"><span>Visibilidad</span>
              <label class="check"><input name="w" type="checkbox" [(ngModel)]="f.showOnWeb" /> Reservable en la web y WhatsApp</label>
              <label class="check"><input name="a" type="checkbox" [(ngModel)]="f.active" /> Activo</label>
            </div>
          </div>
          @if (error()) { <p class="error-text">{{ error() }}</p> }
          <footer><button class="btn" type="submit">Guardar</button></footer>
        </form>
      </div>
    }
  `,
  styles: `tr.off { opacity: 0.55; } .check { display: flex; gap: 0.4rem; align-items: center; color: var(--text); } .check input { width: auto; } .sheet { overflow-x: auto; }`,
})
export class CatalogPage implements OnInit {
  private readonly api = inject(Api);
  readonly list = signal<Service[]>([]);
  readonly form = signal<(Omit<Service, 'price'> & { price: number }) | null>(null);
  readonly error = signal('');
  protected readonly money = money;

  ngOnInit() {
    void this.load();
  }
  async load() {
    this.list.set(await this.api.get<Service[]>('treatments', { all: true }));
  }
  edit(s: Service | null) {
    this.error.set('');
    this.form.set(s ? { ...s, price: Number(s.price) } : { id: 0, code: '', name: '', description: '', durationMin: 30, price: 0, showOnWeb: true, active: true });
  }
  async save() {
    const { id, ...f } = this.form()!;
    const body = { ...f, description: f.description || undefined, price: Number(f.price), durationMin: Number(f.durationMin) };
    try {
      if (id) await this.api.patch(`treatments/${id}`, body);
      else await this.api.post('treatments', body);
      this.form.set(null);
      await this.load();
    } catch (e) {
      this.error.set(errorMessage(e));
    }
  }
}
