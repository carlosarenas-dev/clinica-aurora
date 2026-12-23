import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import { z } from 'zod';
import { RolesPolicy } from '../auth/roles.policy.js';
import { idParam } from '../common/schemas.js';
import { treatmentSchema, updateTreatmentSchema, type TreatmentInput, type UpdateTreatment } from './treatments.schemas.js';
import { TreatmentsService } from './treatments.service.js';

@Controller('treatments')
export class TreatmentsController {
  constructor(private readonly treatments: TreatmentsService) {}

  @Get()
  @Can(RolesPolicy, 'staff')
  list(@Query('all', { schema: z.stringbool().optional() }) all?: boolean) {
    return this.treatments.list(!all);
  }

  @Post()
  @Can(RolesPolicy, 'catalog')
  create(@Body({ schema: treatmentSchema }) body: TreatmentInput) {
    return this.treatments.create(body);
  }

  @Patch(':id')
  @Can(RolesPolicy, 'catalog')
  update(@Param('id', { schema: idParam }) id: number, @Body({ schema: updateTreatmentSchema }) body: UpdateTreatment) {
    return this.treatments.update(id, body);
  }
}
