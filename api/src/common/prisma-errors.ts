import { ConflictException, NotFoundException } from '@nestjs/common';

/** Traduce errores conocidos de Prisma a respuestas HTTP. */
export function mapPrismaError(e: unknown, what = 'registro'): never {
  const code = (e as { code?: string })?.code;
  if (code === 'P2002') throw new ConflictException(`Ya existe un ${what} con esos datos`);
  if (code === 'P2025') throw new NotFoundException(`${what} no encontrado`);
  throw e;
}
