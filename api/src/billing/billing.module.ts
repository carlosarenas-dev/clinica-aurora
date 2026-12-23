import { Module } from '@nestjs/common';
import { BillingController } from './billing.controller.js';
import { BillingService } from './billing.service.js';
import { SunatService } from './sunat.service.js';

@Module({ controllers: [BillingController], providers: [BillingService, SunatService], exports: [BillingService] })
export class BillingModule {}
