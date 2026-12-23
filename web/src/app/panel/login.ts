import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Auth } from '../core/auth';
import { errorMessage } from '../core/format';

@Component({
  selector: 'app-login',
  imports: [FormsModule, RouterLink],
  template: `
    <main>
      <section class="side">
        <a routerLink="/" class="back">← Volver a la web</a>
        <div>
          <p class="kicker">Clínica Dental Aurora</p>
          <h1>Acceso del personal</h1>
          <ul>
            <li>Tus citas del día y de la semana</li>
            <li>Fichas de tus pacientes, historia clínica y odontograma</li>
            <li>Agendar citas, registrar pagos y responder mensajes de la web</li>
          </ul>
        </div>
        <small>Uso exclusivo del equipo de la clínica.</small>
      </section>
      <section class="form-side">
        <form (ngSubmit)="submit()" class="card">
          <h2>Ingresar</h2>
          <label class="field"><span>{{ demo ? 'Usuario' : 'Correo' }}</span><input [type]="demo ? 'text' : 'email'" autocapitalize="none" name="email" [(ngModel)]="email" required autocomplete="username" /></label>
          <label class="field"><span>Contraseña</span><input type="password" name="password" [(ngModel)]="password" required autocomplete="current-password" /></label>
          @if (error()) {
            <p class="error-text">{{ error() }}</p>
          }
          <button class="btn" type="submit" [disabled]="busy()">{{ busy() ? 'Ingresando…' : 'Ingresar' }}</button>
          @if (demo) {
            <p class="demo">Demo: usuario <b>admin</b>, contraseña <b>admin</b></p>
          } @else {
            <p class="demo">Demo: admin&#64;clinica.test, recepcion&#64;clinica.test, drarojas&#64;clinica.test o drmendoza&#64;clinica.test · clave Admin12345</p>
          }
        </form>
      </section>
    </main>
  `,
  styles: `
    main { min-height: 100dvh; display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
    .side { background: var(--ink); color: #c9cdea; padding: clamp(1.5rem, 4vw, 3rem); display: flex; flex-direction: column; justify-content: space-between; gap: 2rem; }
    .back { color: #c9cdea; text-decoration: none; font-size: 0.9rem; }
    .back:hover { color: var(--white); }
    .kicker { font-size: 0.78rem; letter-spacing: 0.16em; text-transform: uppercase; color: var(--gum); font-weight: 600; }
    h1 { color: var(--white); font-size: clamp(2.2rem, 4.5vw, 3.6rem); letter-spacing: -0.035em; margin: 0.6rem 0 1.5rem; font-variation-settings: 'wdth' 85; }
    ul { margin: 0; padding: 0; list-style: none; display: grid; gap: 0.6rem; }
    li { padding-left: 1.4rem; position: relative; }
    li::before { content: ''; position: absolute; left: 0; top: 0.55em; width: 0.6rem; height: 2px; background: var(--gum); }
    small { color: #8f96c2; }
    .form-side { display: grid; place-items: center; padding: 1.5rem; }
    .card { width: min(360px, 100%); display: grid; gap: 1rem; }
    h2 { font-size: 1.7rem; margin-bottom: 0.25rem; }
    .btn { margin-top: 0.5rem; }
    .demo { font-size: 0.8rem; color: var(--slate); }
    @media (max-width: 800px) { main { grid-template-columns: 1fr; } .side { gap: 1.25rem; } }
  `,
})
export class Login {
  private readonly auth = inject(Auth);
  private readonly router = inject(Router);
  /** La demo pública se marca con <meta name="demo"> al publicarla. */
  readonly demo = !!document.querySelector('meta[name="demo"]');
  email = '';
  password = '';
  readonly busy = signal(false);
  readonly error = signal('');

  async submit() {
    this.busy.set(true);
    this.error.set('');
    try {
      await this.auth.signIn(this.email, this.password);
      this.router.navigateByUrl('/panel');
    } catch (e) {
      this.error.set(errorMessage(e));
    } finally {
      this.busy.set(false);
    }
  }
}
