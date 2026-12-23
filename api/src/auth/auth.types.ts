import type { Role } from '../generated/prisma/enums.js';
import type { Perm } from './access.js';

export interface SessionUser {
  id: number;
  email: string;
  firstName: string;
  lastName: string;
  role: Role;
  /** Permisos del rol (ver access.ts), cargados en cada petición. */
  perms: Perm[];
}

declare module '@nestjs/authentication' {
  interface AuthenticationTypes {
    user: SessionUser;
    refreshTokens: false;
  }
}
