import { Injectable } from '@nestjs/common';
import { AuthenticationRegistry, JwtBearerProvider, type JwtClaims } from '@nestjs/authentication';
import { PrismaService } from '../prisma/prisma.service.js';
import { AccessService } from './access.service.js';
import type { SessionUser } from './auth.types.js';

export const sessionUserSelect = { id: true, email: true, firstName: true, lastName: true, role: true } as const;

@Injectable()
export class JwtAuth extends JwtBearerProvider<SessionUser> {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    registry: AuthenticationRegistry,
  ) {
    super();
    registry.registerProvider(this);
  }

  /** Se carga el usuario en cada petición: un cambio de rol o una baja aplica al instante. */
  async validate({ sub }: JwtClaims): Promise<SessionUser | null> {
    const id = Number(sub);
    if (!Number.isInteger(id)) return null;
    const user = await this.prisma.user.findFirst({ where: { id, active: true }, select: sessionUserSelect });
    return user && { ...user, perms: await this.access.perms(user.role) };
  }
}
