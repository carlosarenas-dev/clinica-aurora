import { Injectable, NotFoundException } from '@nestjs/common';
import { mapPrismaError } from '../common/prisma-errors.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { ClinicalNoteInput, PatientInput, ToothInput, UpdatePatient } from './patients.schemas.js';

function toData<T extends { birthDate?: string }>(p: T) {
  const { birthDate, ...rest } = p;
  return { ...rest, ...(birthDate !== undefined ? { birthDate: new Date(birthDate) } : {}) };
}

@Injectable()
export class PatientsService {
  constructor(private readonly prisma: PrismaService) {}

  async search(q: string | undefined, page: number, size: number, dentistId?: number) {
    const terms = (q ?? '').trim().split(/\s+/).filter(Boolean);
    const where: Prisma.PatientWhereInput = terms.length
      ? {
          AND: terms.map((t) => ({
            OR: [
              { firstName: { contains: t, mode: 'insensitive' } },
              { lastName: { contains: t, mode: 'insensitive' } },
              { docNumber: { startsWith: t } },
              { phone: { contains: t.replace(/\D/g, '') || '__' } },
            ],
          })),
        }
      : {};
    if (dentistId) where.appointments = { some: { dentistId } };
    const [total, items] = await Promise.all([
      this.prisma.patient.count({ where }),
      this.prisma.patient.findMany({
        where,
        orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
        skip: (page - 1) * size,
        take: size,
        select: {
          id: true, docType: true, docNumber: true, firstName: true, lastName: true, phone: true, email: true, birthDate: true,
          sex: true, allergies: true, photo: true,
          _count: { select: { appointments: { where: { status: 'COMPLETED' } } } },
        },
      }),
    ]);
    // Última visita y próxima cita de los pacientes de esta página (para las tarjetas).
    const ids = items.map((p) => p.id);
    const now = new Date();
    const [last, next] = await Promise.all([
      this.prisma.appointment.groupBy({ by: ['patientId'], where: { patientId: { in: ids }, status: 'COMPLETED' }, _max: { startsAt: true } }),
      this.prisma.appointment.groupBy({ by: ['patientId'], where: { patientId: { in: ids }, status: { in: ['PENDING', 'CONFIRMED'] }, startsAt: { gte: now } }, _min: { startsAt: true } }),
    ]);
    const lastOf = new Map(last.map((x) => [x.patientId, x._max.startsAt]));
    const nextOf = new Map(next.map((x) => [x.patientId, x._min.startsAt]));
    return {
      total, page, size,
      items: items.map(({ photo, _count, ...p }) => ({
        ...p, hasPhoto: !!photo, visits: _count.appointments, lastVisit: lastOf.get(p.id) ?? null, nextVisit: nextOf.get(p.id) ?? null,
      })),
    };
  }

  async get(id: number) {
    const p = await this.prisma.patient.findUnique({
      where: { id },
      include: {
        appointments: {
          orderBy: { startsAt: 'desc' },
          take: 200,
          include: { service: { select: { name: true, price: true } }, dentist: { select: { id: true, firstName: true, lastName: true, color: true } } },
        },
        _count: { select: { files: true, clinicalNotes: true } },
        invoices: {
          orderBy: { issuedAt: 'desc' },
          take: 50,
          select: { id: true, type: true, series: true, number: true, issuedAt: true, total: true, status: true },
        },
      },
    });
    if (!p) throw new NotFoundException('Paciente no encontrado');
    return p;
  }

  async create(input: PatientInput) {
    try {
      return await this.prisma.patient.create({ data: toData(input) });
    } catch (e) {
      mapPrismaError(e, 'paciente');
    }
  }

  async update(id: number, input: UpdatePatient) {
    try {
      return await this.prisma.patient.update({ where: { id }, data: toData(input) });
    } catch (e) {
      mapPrismaError(e, 'paciente');
    }
  }

  notes(patientId: number) {
    return this.prisma.clinicalNote.findMany({
      where: { patientId },
      orderBy: { date: 'desc' },
      include: { author: { select: { firstName: true, lastName: true } } },
    });
  }

  async addNote(patientId: number, authorId: number, input: ClinicalNoteInput) {
    await this.ensure(patientId);
    return this.prisma.clinicalNote.create({
      data: { ...input, patientId, authorId },
      include: { author: { select: { firstName: true, lastName: true } } },
    });
  }

  odontogram(patientId: number) {
    return this.prisma.toothRecord.findMany({ where: { patientId }, orderBy: [{ tooth: 'asc' }] });
  }

  async setTooth(patientId: number, { tooth, surface, condition, notes }: ToothInput) {
    await this.ensure(patientId);
    // surface null no entra en un índice único de Postgres: se busca a mano.
    const existing = await this.prisma.toothRecord.findFirst({ where: { patientId, tooth, surface } });
    if (condition === 'sano') {
      if (existing) await this.prisma.toothRecord.delete({ where: { id: existing.id } });
      return null;
    }
    return existing
      ? this.prisma.toothRecord.update({ where: { id: existing.id }, data: { condition, notes } })
      : this.prisma.toothRecord.create({ data: { patientId, tooth, surface, condition, notes } });
  }

  private async ensure(id: number) {
    const found = await this.prisma.patient.count({ where: { id } });
    if (!found) throw new NotFoundException('Paciente no encontrado');
  }
}
