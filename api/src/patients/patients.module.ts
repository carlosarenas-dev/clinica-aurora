import { Module } from '@nestjs/common';
import { PatientFilesController, PatientPhotoController } from './files.controller.js';
import { PatientsController } from './patients.controller.js';
import { PatientsService } from './patients.service.js';

@Module({ controllers: [PatientsController, PatientFilesController, PatientPhotoController], providers: [PatientsService], exports: [PatientsService] })
export class PatientsModule {}
