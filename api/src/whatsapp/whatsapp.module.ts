import { Module } from '@nestjs/common';
import { AppointmentsModule } from '../appointments/appointments.module.js';
import { BotService } from './bot.service.js';
import { NotificationsService } from './notifications.service.js';
import { WaClient } from './wa.client.js';
import { WhatsappController, WhatsappWebhookController } from './whatsapp.controller.js';
import { WhatsappService } from './whatsapp.service.js';

@Module({
  imports: [AppointmentsModule],
  controllers: [WhatsappWebhookController, WhatsappController],
  providers: [WaClient, BotService, WhatsappService, NotificationsService],
  exports: [WhatsappService],
})
export class WhatsappModule {}
