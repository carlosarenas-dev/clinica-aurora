import { Module } from '@nestjs/common';
import { DashboardController } from './dashboard.controller.js';
import { ReportsController } from './reports.controller.js';

@Module({ controllers: [DashboardController, ReportsController] })
export class DashboardModule {}
