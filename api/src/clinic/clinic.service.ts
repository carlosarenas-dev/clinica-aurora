import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import type { ClinicInput } from './clinic.controller.js';

@Injectable()
export class ClinicService {
  constructor(private readonly prisma: PrismaService) {}

  async get() {
    const c = await this.prisma.clinic.findUnique({ where: { id: 1 } });
    if (!c) throw new NotFoundException('Faltan los datos de la clínica (ejecuta el seed)');
    return c;
  }

  update(input: ClinicInput) {
    return this.prisma.clinic.update({ where: { id: 1 }, data: input });
  }
}
