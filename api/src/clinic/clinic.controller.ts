import { Body, Controller, Get, Patch } from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import { z } from 'zod';
import { RolesPolicy } from '../auth/roles.policy.js';
import { timeStr } from '../common/schemas.js';
import { ClinicService } from './clinic.service.js';

const clinicSchema = z
  .object({
    tradeName: z.string().trim().min(1).max(120),
    legalName: z.string().trim().min(1).max(200),
    ruc: z.string().regex(/^(10|20)\d{9}$/, 'RUC inválido'),
    address: z.string().trim().min(1).max(200),
    ubigeo: z.string().regex(/^\d{6}$/),
    district: z.string().trim().toUpperCase(),
    province: z.string().trim().toUpperCase(),
    department: z.string().trim().toUpperCase(),
    phone: z.string().trim().max(30),
    email: z.email(),
    openingHour: timeStr,
    closingHour: timeStr,
    slotMinutes: z.number().int().min(10).max(120),
  })
  .partial();
export type ClinicInput = z.infer<typeof clinicSchema>;

@Controller('clinic')
export class ClinicController {
  constructor(private readonly clinic: ClinicService) {}

  @Get()
  @Can(RolesPolicy, 'staff')
  get() {
    return this.clinic.get();
  }

  @Patch()
  @Can(RolesPolicy, 'settings')
  update(@Body({ schema: clinicSchema }) body: ClinicInput) {
    return this.clinic.update(body);
  }
}
