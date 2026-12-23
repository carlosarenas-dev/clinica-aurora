import { StandardSchemaValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';

/** Configuración HTTP común al servidor y a las pruebas e2e. La app debe crearse con `rawBody: true`. */
export function configureApp(app: NestExpressApplication) {
  app.setGlobalPrefix('api');
  // Detrás de un proxy (nginx), la IP real del visitante viene en X-Forwarded-For: sin esto todos compartirían el límite de peticiones.
  if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY));
  // Los archivos del paciente (radiografías, PDF) llegan en base64 dentro del JSON.
  app.useBodyParser('json', { limit: '18mb' });
  app.enableCors({ origin: (process.env.WEB_ORIGIN ?? 'http://localhost:4200').split(',') });
  app.useGlobalPipes(new StandardSchemaValidationPipe());
  app.enableShutdownHooks();
  return app;
}
