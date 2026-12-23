import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { CredentialsService } from '../auth/credentials.service.js';
import { mapPrismaError } from '../common/prisma-errors.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { CreateStaff, UpdateStaff } from './staff.schemas.js';

const publicFields = {
  id: true, email: true, firstName: true, lastName: true, docNumber: true, phone: true,
  role: true, specialty: true, color: true, active: true, createdAt: true,
  schedules: { select: { weekday: true, startTime: true, endTime: true }, orderBy: [{ weekday: 'asc' }, { startTime: 'asc' }] },
} satisfies Prisma.UserSelect;

@Injectable()
export class StaffService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly credentials: CredentialsService,
  ) {}

  list(includeInactive = false) {
    return this.prisma.user.findMany({
      where: includeInactive ? {} : { active: true },
      select: publicFields,
      orderBy: [{ role: 'asc' }, { lastName: 'asc' }],
    });
  }

  dentists() {
    return this.prisma.user.findMany({
      where: { active: true, role: 'DENTIST' },
      select: { id: true, firstName: true, lastName: true, specialty: true, color: true, license: true, bio: true },
      orderBy: { lastName: 'asc' },
    });
  }

  async get(id: number) {
    const user = await this.prisma.user.findUnique({ where: { id }, select: publicFields });
    if (!user) throw new NotFoundException('Trabajador no encontrado');
    return user;
  }

  async create({ password, schedules, ...data }: CreateStaff) {
    try {
      return await this.prisma.user.create({
        data: {
          ...data,
          passwordHash: await this.credentials.hash(password),
          schedules: schedules ? { create: schedules } : undefined,
        },
        select: publicFields,
      });
    } catch (e) {
      mapPrismaError(e, 'trabajador');
    }
  }

  async update(id: number, currentUserId: number, { password, schedules, ...data }: UpdateStaff) {
    if (id === currentUserId && (data.active === false || (data.role && data.role !== 'ADMIN'))) {
      throw new BadRequestException('No puedes desactivarte ni quitarte el rol de administrador');
    }
    try {
      return await this.prisma.$transaction(async (tx) => {
        if (schedules) {
          await tx.staffSchedule.deleteMany({ where: { userId: id } });
          await tx.staffSchedule.createMany({ data: schedules.map((s) => ({ ...s, userId: id })) });
        }
        return tx.user.update({
          where: { id },
          data: { ...data, ...(password ? { passwordHash: await this.credentials.hash(password) } : {}) },
          select: publicFields,
        });
      });
    } catch (e) {
      mapPrismaError(e, 'trabajador');
    }
  }
}
