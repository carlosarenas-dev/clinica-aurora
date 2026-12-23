import { HttpInterceptorFn } from '@angular/common/http';
import { inject, Injectable, signal, computed } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { catchError, throwError } from 'rxjs';

export type Role = 'ADMIN' | 'DENTIST' | 'RECEPTION' | 'ASSISTANT';
/** Permisos del panel (catálogo en api/src/auth/access.ts). 'admin' = solo el rol ADMIN. */
export type Perm =
  | 'agenda' | 'agenda.book' | 'patients' | 'patients.edit' | 'files' | 'clinical'
  | 'billing' | 'messages' | 'chat' | 'reports' | 'staff' | 'catalog' | 'settings';
export interface SessionUser { id: number; email: string; firstName: string; lastName: string; role: Role; perms: Perm[] }

const KEY = 'aurora.session';

@Injectable({ providedIn: 'root' })
export class Auth {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly session = signal<{ token: string; user: SessionUser; exp: number } | null>(this.load());

  readonly user = computed(() => this.session()?.user ?? null);
  readonly token = computed(() => this.session()?.token ?? null);

  can(perm: Perm | 'admin'): boolean {
    const u = this.user();
    if (!u) return false;
    if (u.role === 'ADMIN') return true;
    return perm !== 'admin' && (u.perms ?? []).includes(perm);
  }

  /** Recarga usuario y permisos (un cambio de accesos aplica sin volver a entrar). */
  async refresh() {
    const s = this.session();
    if (!s) return;
    const user = await firstValueFrom(this.http.get<SessionUser>('/api/auth/me'));
    const next = { ...s, user };
    localStorage.setItem(KEY, JSON.stringify(next));
    this.session.set(next);
  }

  async signIn(email: string, password: string) {
    const res = await firstValueFrom(this.http.post<{ accessToken: string; expiresIn: number; user: SessionUser }>('/api/auth/sign-in', { email, password }));
    const s = { token: res.accessToken, user: res.user, exp: Date.now() + res.expiresIn * 1000 };
    localStorage.setItem(KEY, JSON.stringify(s));
    this.session.set(s);
  }

  signOut() {
    localStorage.removeItem(KEY);
    this.session.set(null);
    this.router.navigateByUrl('/panel/ingresar');
  }

  private load() {
    try {
      const s = JSON.parse(localStorage.getItem(KEY) ?? 'null');
      return s && s.exp > Date.now() ? s : null;
    } catch {
      return null;
    }
  }
}

/** Carpeta donde está publicada la web («/» o, por ejemplo, «/proyectos/aurora/»). */
const BASE = new URL('.', document.baseURI).pathname;

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(Auth);
  const token = auth.token();
  const r = req.url.startsWith('/api/')
    ? req.clone({ url: BASE + req.url.slice(1), setHeaders: token ? { Authorization: `Bearer ${token}` } : {} })
    : req;
  return next(r).pipe(
    catchError((e) => {
      if (e.status === 401 && token) auth.signOut();
      return throwError(() => e);
    }),
  );
};

let refreshed = false;
/** Exige sesión; la primera vez por carga trae los permisos vigentes del servidor. */
export const signedIn: CanActivateFn = async () => {
  const auth = inject(Auth);
  const router = inject(Router);
  if (!auth.user()) return router.parseUrl('/panel/ingresar');
  if (!refreshed) {
    refreshed = true;
    await auth.refresh().catch(() => undefined);
  }
  return auth.user() ? true : router.parseUrl('/panel/ingresar');
};

/** Guard de ruta por permiso: sin él, vuelve al inicio del panel. */
export const allow = (perm: Perm | 'admin'): CanActivateFn => () => (inject(Auth).can(perm) ? true : inject(Router).parseUrl('/panel'));
