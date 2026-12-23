import { Module } from '@nestjs/common';
import { BillingModule } from '../billing/billing.module.js';
import { AppointmentsController, FollowUpsController } from './appointments.controller.js';
import { AppointmentsService } from './appointments.service.js';

@Module({ imports: [BillingModule], controllers: [AppointmentsController, FollowUpsController], providers: [AppointmentsService], exports: [AppointmentsService] })
export class AppointmentsModule {}
