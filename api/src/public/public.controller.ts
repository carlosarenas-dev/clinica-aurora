import { Body, Controller, Get, Post } from '@nestjs/common';
import { Public } from '@nestjs/authentication';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import { ClinicService } from '../clinic/clinic.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { StaffService } from '../staff/staff.service.js';
import { TreatmentsService } from '../treatments/treatments.service.js';

const contactSchema = z.object({
  name: z.string().trim().min(2).max(120),
  phone: z.string().trim().max(20).optional(),
  email: z.email().trim().toLowerCase().optional(),
  topic: z.enum(['cita', 'consulta', 'presupuesto', 'reclamo', 'otro']).default('cita'),
  body: z.string().trim().min(5).max(2000),
}).refine((c) => c.phone || c.email, { message: 'Déjanos un celular o un correo para responderte' });
type Contact = z.infer<typeof contactSchema>;

/** Endpoints abiertos que usa la web pública (solo informativa: las citas las agenda recepción). */
@Public()
@Controller('public')
export class PublicController {
  constructor(
    private readonly clinic: ClinicService,
    private readonly treatments: TreatmentsService,
    private readonly staff: StaffService,
    private readonly prisma: PrismaService,
  ) {}

  @Get('clinic')
  async info() {
    const c = await this.clinic.get();
    return { name: c.tradeName, legalName: c.legalName, ruc: c.ruc, address: c.address, district: c.district, phone: c.phone, email: c.email, openingHour: c.openingHour, closingHour: c.closingHour };
  }

  @Get('services')
  services() {
    return this.treatments.listForWeb();
  }

  @Get('dentists')
  dentists() {
    return this.staff.dentists();
  }

  @Post('contact')
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  async contact(@Body({ schema: contactSchema }) c: Contact) {
    await this.prisma.contactMessage.create({ data: c });
    return { ok: true };
  }
}
