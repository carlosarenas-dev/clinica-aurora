import { Global, Module } from '@nestjs/common';
import { ClinicController } from './clinic.controller.js';
import { ClinicService } from './clinic.service.js';

@Global()
@Module({ controllers: [ClinicController], providers: [ClinicService], exports: [ClinicService] })
export class ClinicModule {}
