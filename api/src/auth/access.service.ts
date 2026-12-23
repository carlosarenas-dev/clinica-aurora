import { Injectable } from '@nestjs/common';
import type { Role } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { DEFAULT_ACCESS, PERM_KEYS, PERMISSIONS, type Perm } from './access.js';

/** Permisos por rol, con caché en memoria (se invalida al guardar). */
@Injectable()
export class AccessService {
  private cache?: Map<Role, Perm[]>;

  constructor(private readonly prisma: PrismaService) {}

  async perms(role: Role): Promise<Perm[]> {
    if (role === 'ADMIN') return [...PERM_KEYS];
    return (await this.load()).get(role) ?? [];
  }

  async matrix() {
    const m = await this.load();
    return {
      permissions: PERMISSIONS,
      roles: { ADMIN: [...PERM_KEYS], DENTIST: m.get('DENTIST') ?? [], RECEPTION: m.get('RECEPTION') ?? [], ASSISTANT: m.get('ASSISTANT') ?? [] },
    };
  }

  async save(roles: Partial<Record<Exclude<Role, 'ADMIN'>, string[]>>) {
    for (const [role, list] of Object.entries(roles) as [Exclude<Role, 'ADMIN'>, string[]][]) {
      const perms = PERM_KEYS.filter((k) => list.includes(k));
      // Sin ver la agenda o los pacientes, los permisos que cuelgan de ellos no tienen sentido.
      const clean = perms.filter((k) => !(k.startsWith('agenda.') && !perms.includes('agenda')) && !(['patients.edit', 'files', 'clinical'].includes(k) && !perms.includes('patients')));
      await this.prisma.roleAccess.upsert({ where: { role }, create: { role, perms: clean }, update: { perms: clean } });
    }
    this.cache = undefined;
    return this.matrix();
  }

  async reset() {
    await this.prisma.roleAccess.deleteMany();
    this.cache = undefined;
    return this.matrix();
  }

  private async load() {
    if (this.cache) return this.cache;
    const rows = await this.prisma.roleAccess.findMany();
    const m = new Map<Role, Perm[]>();
    for (const [role, def] of Object.entries(DEFAULT_ACCESS) as [Role, Perm[]][]) {
      const row = rows.find((r) => r.role === role);
      m.set(role, row ? (row.perms.filter((p) => (PERM_KEYS as string[]).includes(p)) as Perm[]) : def);
    }
    this.cache = m;
    return m;
  }
}
