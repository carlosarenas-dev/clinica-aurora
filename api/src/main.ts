import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { configureApp } from './setup.js';

async function bootstrap() {
  // rawBody: la firma del webhook de WhatsApp se valida sobre el cuerpo original.
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { rawBody: true });
  await configureApp(app).listen(process.env.PORT ?? 3000);
}
await bootstrap();
