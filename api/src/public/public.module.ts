import { Module } from '@nestjs/common';
import { StaffModule } from '../staff/staff.module.js';
import { TreatmentsModule } from '../treatments/treatments.module.js';
import { PublicController } from './public.controller.js';

@Module({ imports: [StaffModule, TreatmentsModule], controllers: [PublicController] })
export class PublicModule {}
