import { Injectable } from '@nestjs/common';
import { PasswordHasher } from '@nestjs/authentication';
import { PrismaService } from '../prisma/prisma.service.js';
import { sessionUserSelect } from './jwt-auth.provider.js';

@Injectable()
export class CredentialsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly hasher: PasswordHasher,
  ) {}

  hash(password: string) {
    return this.hasher.hash(password);
  }

  /** Usuario si el correo y la clave son correctos; null en otro caso (mismo tiempo de respuesta). */
  async verify(email: string, password: string) {
    const found = await this.prisma.user.findFirst({
      where: { email: email.toLowerCase(), active: true },
      select: { ...sessionUserSelect, passwordHash: true },
    });
    const valid = await this.hasher.verify(password, found?.passwordHash);
    if (!valid || !found) return null;
    const { passwordHash, ...user } = found;
    if (this.hasher.needsRehash(passwordHash)) {
      await this.prisma.user.update({ where: { id: user.id }, data: { passwordHash: await this.hasher.hash(password) } });
    }
    return user;
  }
}
