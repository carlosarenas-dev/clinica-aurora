# Clínica Dental Aurora

![Web pública](docs/img/web.png)

Sistema todo en uno para una clínica dental (negocio ficticio, Lima):

- **Web pública** de captación (nosotros, tratamientos y precios, equipo, primera visita, preguntas, contacto y Libro de Reclamaciones). No agenda citas: el paciente escribe por WhatsApp, llama o deja sus datos en el formulario.
- **Panel** para el personal, con permisos por rol (administración, odontología, recepción, asistencia):
  - Agenda diaria por odontólogo, con horarios de atención y reprogramación. Recepción registra la cita con los datos del paciente y el pago (Yape, Plin, transferencia, tarjeta o efectivo); con pago queda confirmada, sin pago queda pendiente.
  - Pacientes: ficha, historia clínica, odontograma FDI de 5 caras, citas y comprobantes.
  - Caja: boletas, facturas y notas de crédito electrónicas **enviadas directamente a SUNAT** (UBL 2.1 firmado con XMLDSig, CDR, QR).
  - WhatsApp: bandeja de conversaciones, asistente automático (ver, confirmar o cancelar citas, precios, horario; "Pedir una cita" deriva a recepción) y avisos automáticos (confirmación, cambios y recordatorio del día anterior).
  - Personal, servicios y precios, y datos de la empresa emisora.

| Agenda | Boleta electrónica | WhatsApp |
| --- | --- | --- |
| ![Agenda](docs/img/agenda.png) | ![Boleta](docs/img/boleta.png) | ![WhatsApp](docs/img/whatsapp.png) |

## Stack

| Parte | Tecnología |
| --- | --- |
| `api/` | NestJS 12 (ESM), Prisma 7, PostgreSQL 17, Zod |
| `web/` | Angular 22 (standalone, signals, zoneless) |
| SUNAT | xml-crypto, fflate y SOAP `billService` |
| WhatsApp | WhatsApp Cloud API de Meta (webhook + Graph API) |

## Puesta en marcha

```bash
docker compose up -d                 # PostgreSQL en :5432

cd api
cp .env.example .env                 # completa JWT_SECRET (openssl rand -base64 32)
mkdir -p certs && openssl req -x509 -newkey rsa:2048 -nodes -days 3650 \
  -keyout certs/sunat-key.pem -out certs/sunat-cert.pem -subj "/CN=20123456789"
npm install
npm run db:migrate && npm run db:seed
npm run start:dev                    # http://localhost:3000/api

cd ../web
npm install
npm start                            # http://localhost:4200 (redirige /api a la API)
```

Usuarios de demostración (clave `Admin12345`): `admin@clinica.test`, `drmendoza@clinica.test`, `drarojas@clinica.test`, `recepcion@clinica.test`.

`npm run db:demo` llena el panel con pacientes, citas, pagos e historias clínicas ficticias.

### Todo en Docker

Con `api/.env` y los certificados ya creados:

```bash
docker compose --profile app up -d --build                       # http://localhost:8080
docker compose --profile app run --rm migrate npx prisma db seed  # primera vez
```

## Pruebas

```bash
cd api
npm test                             # unitarias: XML UBL, firma digital, respuestas de SUNAT, fechas
docker compose exec db createdb -U dental dental_test   # una sola vez
npm run test:e2e                     # API completa contra PostgreSQL, con SUNAT simulado
```

Las e2e cubren lo que más cuesta si falla: permisos por rol, dos reservas simultáneas del mismo hueco, doble cobro, IGV de la boleta, devolución con SUNAT caído y firma del webhook de WhatsApp. Usan una base aparte (`TEST_DATABASE_URL`), que se vacía en cada corrida.

## Facturación electrónica

Por defecto se usa el **entorno beta de SUNAT** (gratuito; usuario `MODDATOS`, acepta un certificado autofirmado). Para producción:

1. Convierte el certificado digital de la empresa: `openssl pkcs12 -in cert.pfx -nocerts -nodes -out certs/sunat-key.pem` y `openssl pkcs12 -in cert.pfx -clcerts -nokeys -out certs/sunat-cert.pem`.
2. En `.env`: `SUNAT_ENV=production`, `SUNAT_SOL_USER` y `SUNAT_SOL_PASS` del usuario SOL secundario.
3. Actualiza RUC, razón social, dirección y ubigeo en *Datos de la clínica*.

Las boletas se envían una por una (`sendBill`), y la anulación se hace con nota de crédito (motivo 01).

## WhatsApp

Sin `WA_TOKEN`, el sistema funciona en **modo prueba**: los mensajes se guardan pero no salen, y en la bandeja aparece "Probar como paciente" para conversar con el asistente.

Para conectarlo de verdad (gratis en modo desarrollador de Meta, con hasta 5 números de prueba):

1. Crea una app en developers.facebook.com, agrega el producto WhatsApp y copia el *Phone number ID* y un token.
2. En `.env`: `WA_TOKEN`, `WA_PHONE_NUMBER_ID`, `WA_APP_SECRET` (firma del webhook) y `WA_VERIFY_TOKEN`.
3. Webhook: `https://<tu-dominio>/api/whatsapp/webhook` (en local, con un túnel como `cloudflared tunnel --url http://localhost:3000`), suscrito al campo `messages`.
4. Para escribir a pacientes que no han escrito en 24 h (recordatorios), crea una plantilla con 4 parámetros (nombre, fecha, hora, servicio) y pon su nombre en `WA_REMINDER_TEMPLATE`.
