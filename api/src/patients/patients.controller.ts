import { Body, Controller, Get, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { z } from 'zod';
import { RolesPolicy } from '../auth/roles.policy.js';
import type { SessionUser } from '../auth/auth.types.js';
import { idParam } from '../common/schemas.js';
import {
  clinicalNoteSchema, patientSchema, toothSchema, updatePatientSchema,
  type ClinicalNoteInput, type PatientInput, type ToothInput, type UpdatePatient,
} from './patients.schemas.js';
import { PatientsService } from './patients.service.js';

@Controller('patients')
@Can(RolesPolicy, 'patients')
export class PatientsController {
  constructor(private readonly patients: PatientsService) {}

  @Get()
  search(
    @CurrentUser() user: SessionUser,
    @Query('q') q?: string,
    @Query('mine') mine?: string,
    @Query('page', { schema: z.coerce.number().int().min(1).default(1) }) page = 1,
    @Query('size', { schema: z.coerce.number().int().min(1).max(100).default(20) }) size = 20,
  ) {
    return this.patients.search(q, page, size, mine === '1' && user.role === 'DENTIST' ? user.id : undefined);
  }

  @Get(':id')
  get(@Param('id', { schema: idParam }) id: number) {
    return this.patients.get(id);
  }

  @Post()
  @Can(RolesPolicy, 'patientsEdit')
  create(@Body({ schema: patientSchema }) body: PatientInput) {
    return this.patients.create(body);
  }

  @Patch(':id')
  @Can(RolesPolicy, 'patientsEdit')
  update(@Param('id', { schema: idParam }) id: number, @Body({ schema: updatePatientSchema }) body: UpdatePatient) {
    return this.patients.update(id, body);
  }

  @Get(':id/notes')
  @Can(RolesPolicy, 'clinical')
  notes(@Param('id', { schema: idParam }) id: number) {
    return this.patients.notes(id);
  }

  @Post(':id/notes')
  @Can(RolesPolicy, 'clinical')
  addNote(
    @Param('id', { schema: idParam }) id: number,
    @Body({ schema: clinicalNoteSchema }) body: ClinicalNoteInput,
    @CurrentUser() user: SessionUser,
  ) {
    return this.patients.addNote(id, user.id, body);
  }

  @Get(':id/odontogram')
  @Can(RolesPolicy, 'clinical')
  odontogram(@Param('id', { schema: idParam }) id: number) {
    return this.patients.odontogram(id);
  }

  @Put(':id/odontogram')
  @Can(RolesPolicy, 'clinical')
  setTooth(@Param('id', { schema: idParam }) id: number, @Body({ schema: toothSchema }) body: ToothInput) {
    return this.patients.setTooth(id, body);
  }
}
