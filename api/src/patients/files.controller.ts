import { BadRequestException, Body, Controller, Delete, Get, Header, NotFoundException, Param, Post, Put, StreamableFile } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import { z } from 'zod';
import { RolesPolicy } from '../auth/roles.policy.js';
import type { SessionUser } from '../auth/auth.types.js';
import { idParam } from '../common/schemas.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** Carpeta donde se guardan los archivos (fuera del código; configurable). */
const ROOT = resolve(process.env.STORAGE_DIR ?? 'storage');
const MAX_BYTES = 12 * 1024 * 1024;
const ALLOWED = /^(image\/(png|jpe?g|webp|gif|bmp)|application\/pdf|application\/dicom)$/;

const uploadSchema = z.object({
  name: z.string().trim().min(1).max(160),
  mime: z.string().regex(ALLOWED, 'Formato no permitido: sube imágenes (JPG, PNG, WebP) o PDF'),
  category: z.enum(['RADIOGRAFIA', 'FOTO', 'DOCUMENTO', 'CONSENTIMIENTO', 'OTRO']).default('OTRO'),
  note: z.string().trim().max(300).optional(),
  data: z.string().min(1), // contenido en base64
});
type Upload = z.infer<typeof uploadSchema>;

/** Carpeta digital del paciente: radiografías, fotos, consentimientos y documentos. */
@Controller('patients/:id/files')
@Can(RolesPolicy, 'files')
export class PatientFilesController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  list(@Param('id', { schema: idParam }) id: number) {
    return this.prisma.patientFile.findMany({
      where: { patientId: id },
      orderBy: { createdAt: 'desc' },
      include: { uploadedBy: { select: { firstName: true, lastName: true } } },
    });
  }

  @Post()
  async upload(@Param('id', { schema: idParam }) id: number, @Body({ schema: uploadSchema }) b: Upload, @CurrentUser() user: SessionUser) {
    const patient = await this.prisma.patient.findUnique({ where: { id }, select: { id: true } });
    if (!patient) throw new NotFoundException('Paciente no encontrado');
    const bytes = Buffer.from(b.data.replace(/^data:[^,]+,/, ''), 'base64');
    if (!bytes.length) throw new BadRequestException('El archivo está vacío');
    if (bytes.length > MAX_BYTES) throw new BadRequestException('El archivo supera los 12 MB');
    const ext = (extname(b.name).toLowerCase().replace(/[^.a-z0-9]/g, '') || '.bin').slice(0, 8);
    const key = `patients/${id}/${randomUUID()}${ext}`;
    await mkdir(join(ROOT, 'patients', String(id)), { recursive: true });
    await writeFile(join(ROOT, key), bytes);
    return this.prisma.patientFile.create({
      data: { patientId: id, category: b.category, name: b.name, mime: b.mime, size: bytes.length, storageKey: key, note: b.note, uploadedById: user.id },
      include: { uploadedBy: { select: { firstName: true, lastName: true } } },
    });
  }

  @Get(':fileId/raw')
  async raw(@Param('id', { schema: idParam }) id: number, @Param('fileId', { schema: idParam }) fileId: number) {
    const f = await this.prisma.patientFile.findFirst({ where: { id: fileId, patientId: id } });
    if (!f) throw new NotFoundException('Archivo no encontrado');
    return new StreamableFile(createReadStream(join(ROOT, f.storageKey)), {
      type: f.mime,
      disposition: `inline; filename="${encodeURIComponent(f.name)}"`,
      length: f.size,
    });
  }

  @Delete(':fileId')
  async remove(@Param('id', { schema: idParam }) id: number, @Param('fileId', { schema: idParam }) fileId: number) {
    const f = await this.prisma.patientFile.findFirst({ where: { id: fileId, patientId: id } });
    if (!f) throw new NotFoundException('Archivo no encontrado');
    await this.prisma.patientFile.delete({ where: { id: f.id } });
    await unlink(join(ROOT, f.storageKey)).catch(() => undefined);
    return { ok: true };
  }
}

const photoSchema = z.object({
  mime: z.string().regex(/^image\/(png|jpe?g|webp)$/, 'La foto debe ser JPG, PNG o WebP'),
  data: z.string().min(1),
});
type PhotoUpload = z.infer<typeof photoSchema>;

/** Foto del paciente (para reconocerlo en recepción). */
@Controller('patients/:id/photo')
@Can(RolesPolicy, 'staff')
export class PatientPhotoController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @Header('Cache-Control', 'private, max-age=300')
  async get(@Param('id', { schema: idParam }) id: number) {
    const p = await this.prisma.patient.findUnique({ where: { id }, select: { photo: true } });
    if (!p?.photo) throw new NotFoundException('El paciente no tiene foto');
    const ext = extname(p.photo).slice(1).replace('jpg', 'jpeg');
    return new StreamableFile(createReadStream(join(ROOT, p.photo)), { type: `image/${ext}` });
  }

  @Put()
  @Can(RolesPolicy, 'patientsEdit')
  async put(@Param('id', { schema: idParam }) id: number, @Body({ schema: photoSchema }) b: PhotoUpload) {
    const p = await this.prisma.patient.findUnique({ where: { id }, select: { photo: true } });
    if (!p) throw new NotFoundException('Paciente no encontrado');
    const bytes = Buffer.from(b.data.replace(/^data:[^,]+,/, ''), 'base64');
    if (!bytes.length || bytes.length > 4 * 1024 * 1024) throw new BadRequestException('La foto debe pesar menos de 4 MB');
    const ext = b.mime.split('/')[1].replace('jpeg', 'jpg');
    const key = `patients/${id}/foto-${randomUUID().slice(0, 8)}.${ext}`;
    await mkdir(join(ROOT, 'patients', String(id)), { recursive: true });
    await writeFile(join(ROOT, key), bytes);
    await this.prisma.patient.update({ where: { id }, data: { photo: key } });
    if (p.photo) await unlink(join(ROOT, p.photo)).catch(() => undefined);
    return { photo: key };
  }

  @Delete()
  @Can(RolesPolicy, 'patientsEdit')
  async remove(@Param('id', { schema: idParam }) id: number) {
    const p = await this.prisma.patient.findUnique({ where: { id }, select: { photo: true } });
    if (!p) throw new NotFoundException('Paciente no encontrado');
    await this.prisma.patient.update({ where: { id }, data: { photo: null } });
    if (p.photo) await unlink(join(ROOT, p.photo)).catch(() => undefined);
    return { ok: true };
  }
}
