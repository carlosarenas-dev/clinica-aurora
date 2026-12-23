import { Injectable } from '@nestjs/common';
import { mapPrismaError } from '../common/prisma-errors.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { TreatmentInput, UpdateTreatment } from './treatments.schemas.js';

@Injectable()
export class TreatmentsService {
  constructor(private readonly prisma: PrismaService) {}

  list(onlyActive = true) {
    return this.prisma.service.findMany({ where: onlyActive ? { active: true } : {}, orderBy: { name: 'asc' } });
  }

  listForWeb() {
    return this.prisma.service.findMany({
      where: { active: true, showOnWeb: true },
      select: { id: true, code: true, name: true, description: true, durationMin: true, price: true },
      orderBy: { name: 'asc' },
    });
  }

  async create(input: TreatmentInput) {
    try {
      return await this.prisma.service.create({ data: input });
    } catch (e) {
      mapPrismaError(e, 'servicio');
    }
  }

  async update(id: number, input: UpdateTreatment) {
    try {
      return await this.prisma.service.update({ where: { id }, data: input });
    } catch (e) {
      mapPrismaError(e, 'servicio');
    }
  }
}
