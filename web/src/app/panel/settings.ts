import { Component, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, type Clinic } from '../core/api';
import { errorMessage } from '../core/format';

@Component({
  selector: 'app-settings',
  imports: [FormsModule],
  template: `
    <div class="page">
      <div class="page-head"><div><h1>Datos de la clínica</h1><p>Aparecen en la web, los comprobantes electrónicos y los mensajes</p></div></div>
      @if (c(); as c) {
        <form class="sheet" (ngSubmit)="save()">
          <h2>Empresa emisora</h2>
          <div class="form-grid">
            <label class="field"><span>Nombre comercial</span><input name="tn" [(ngModel)]="c.tradeName" /></label>
            <label class="field"><span>RUC</span><input name="ruc" [(ngModel)]="c.ruc" maxlength="11" /></label>
            <label class="field wide"><span>Razón social</span><input name="ln" [(ngModel)]="c.legalName" /></label>
            <label class="field wide"><span>Dirección fiscal</span><input name="ad" [(ngModel)]="c.address" /></label>
            <label class="field"><span>Distrito</span><input name="di" [(ngModel)]="c.district" /></label>
            <label class="field"><span>Ubigeo</span><input name="ub" [(ngModel)]="c.ubigeo" maxlength="6" /></label>
            <label class="field"><span>Provincia</span><input name="pr" [(ngModel)]="c.province" /></label>
            <label class="field"><span>Departamento</span><input name="de" [(ngModel)]="c.department" /></label>
          </div>
          <h2>Contacto y atención</h2>
          <div class="form-grid">
            <label class="field"><span>Teléfono / WhatsApp</span><input name="ph" [(ngModel)]="c.phone" /></label>
            <label class="field"><span>Correo</span><input name="em" type="email" [(ngModel)]="c.email" /></label>
            <label class="field"><span>Abre</span><input name="op" type="time" [(ngModel)]="c.openingHour" /></label>
            <label class="field"><span>Cierra</span><input name="cl" type="time" [(ngModel)]="c.closingHour" /></label>
            <label class="field"><span>Intervalo de la agenda (min)</span><input name="sl" type="number" min="10" step="5" [(ngModel)]="c.slotMinutes" /></label>
          </div>
          @if (error()) { <p class="error-text">{{ error() }}</p> }
          <div class="end">@if (saved()) {<span class="muted">Guardado</span>}<button class="btn" type="submit">Guardar cambios</button></div>
        </form>
      }
    </div>
  `,
  styles: `form { display: grid; gap: 1rem; max-width: 760px; } h2 { font-size: 1.05rem; margin-top: 0.5rem; } .end { display: flex; gap: 1rem; align-items: center; justify-content: flex-end; }`,
})
export class SettingsPage implements OnInit {
  private readonly api = inject(Api);
  readonly c = signal<Clinic | null>(null);
  readonly error = signal('');
  readonly saved = signal(false);

  async ngOnInit() {
    this.c.set(await this.api.get<Clinic>('clinic'));
  }
  async save() {
    this.error.set('');
    const c = this.c()!;
    try {
      const { tradeName, legalName, ruc, address, ubigeo, district, province, department, phone, email, openingHour, closingHour, slotMinutes } = c;
      this.c.set(await this.api.patch<Clinic>('clinic', { tradeName, legalName, ruc, address, ubigeo, district, province, department, phone: phone ?? undefined, email: email ?? undefined, openingHour, closingHour, slotMinutes: Number(slotMinutes) }));
      this.saved.set(true);
      setTimeout(() => this.saved.set(false), 2500);
    } catch (e) {
      this.error.set(errorMessage(e));
    }
  }
}
