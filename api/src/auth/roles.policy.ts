import { Policy, type PolicyBefore } from '@nestjs/authorization';
import type { SessionUser } from './auth.types.js';
import type { Perm } from './access.js';

/**
 * Permisos del panel. Cada ability corresponde a un permiso del catálogo (`access.ts`);
 * qué rol lo tiene se configura en Accesos y viaja cargado en el usuario de la sesión.
 * ADMIN pasa siempre.
 */
@Policy()
export class RolesPolicy implements PolicyBefore<SessionUser> {
  before(user: SessionUser | null) {
    if (user?.role === 'ADMIN') return true;
  }

  private has(user: SessionUser | null, perm: Perm) {
    return !!user?.perms.includes(perm);
  }

  staff(user: SessionUser | null) {
    return !!user;
  }
  admin(_user: SessionUser | null) {
    return false; // solo ADMIN, que ya pasó por before()
  }
  agenda(user: SessionUser | null) {
    return this.has(user, 'agenda');
  }
  book(user: SessionUser | null) {
    return this.has(user, 'agenda.book');
  }
  patients(user: SessionUser | null) {
    return this.has(user, 'patients');
  }
  patientsEdit(user: SessionUser | null) {
    return this.has(user, 'patients.edit');
  }
  files(user: SessionUser | null) {
    return this.has(user, 'files');
  }
  clinical(user: SessionUser | null) {
    return this.has(user, 'clinical');
  }
  billing(user: SessionUser | null) {
    return this.has(user, 'billing');
  }
  messages(user: SessionUser | null) {
    return this.has(user, 'messages');
  }
  chat(user: SessionUser | null) {
    return this.has(user, 'chat');
  }
  reports(user: SessionUser | null) {
    return this.has(user, 'reports');
  }
  manageStaff(user: SessionUser | null) {
    return this.has(user, 'staff');
  }
  catalog(user: SessionUser | null) {
    return this.has(user, 'catalog');
  }
  settings(user: SessionUser | null) {
    return this.has(user, 'settings');
  }
}
